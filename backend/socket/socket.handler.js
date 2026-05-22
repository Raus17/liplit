import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  getFileFromS3,
  saveFileToS3,
  deleteFileFromS3,
  renameFileInS3,
  getFolderStructureFromS3,
  deleteFolderFromS3,
} from "../controller/aws.controller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP_BASE_PATH = path.join(__dirname, "../tmp");
const bucketName = process.env.S3_BUCKET;

// Ensure tmp directory exists
const ensureTmpDir = (repliId) => {
  const repliPath = path.join(TMP_BASE_PATH, repliId);
  if (!fs.existsSync(repliPath)) {
    fs.mkdirSync(repliPath, { recursive: true });
  }
  return repliPath;
};

// Get local file path
const getLocalFilePath = (repliId, filePath) => {
  const fullPath = path.join(TMP_BASE_PATH, repliId, filePath);
  // Security check: ensure the path is within the repli directory
  if (!fullPath.startsWith(path.join(TMP_BASE_PATH, repliId))) {
    throw new Error("Invalid file path");
  }
  return fullPath;
};

// Apply delta changes to file content
// Changes format: [{ line: 0, column: 0, oldText: "...", newText: "..." }, ...]
// OR Monaco format: [{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 5 }, text: "newText" }, ...]
const applyDeltaChanges = (content, changes) => {
  console.log("[applyDeltaChanges] Starting with", changes?.length || 0, "changes");
  
  if (!changes || changes.length === 0) {
    console.log("[applyDeltaChanges] No changes to apply");
    return content;
  }

  let lines = content.split("\n");
  console.log("[applyDeltaChanges] Initial lines:", lines.length);

  // Sort changes by line number in reverse order to avoid index shifting
  const sortedChanges = [...changes].sort((a, b) => {
    const lineA = a.line !== undefined ? a.line : a.range?.startLineNumber - 1 || 0;
    const lineB = b.line !== undefined ? b.line : b.range?.startLineNumber - 1 || 0;
    return lineB - lineA;
  });

  sortedChanges.forEach((change, idx) => {
    console.log(`[applyDeltaChanges] Applying change ${idx + 1}:`, JSON.stringify(change, null, 2));
    
    if (change.range) {
      // Monaco Editor format
      const startLine = change.range.startLineNumber - 1;
      const endLine = change.range.endLineNumber - 1;
      const startCol = change.range.startColumn - 1;
      const endCol = change.range.endColumn - 1;

      console.log(`[applyDeltaChanges] Monaco format: startLine=${startLine}, endLine=${endLine}, startCol=${startCol}, endCol=${endCol}`);

      if (startLine === endLine) {
        // Single line change
        const line = lines[startLine] || "";
        const newLine =
          line.slice(0, startCol) + change.text + line.slice(endCol);
        lines[startLine] = newLine;
        console.log(`[applyDeltaChanges] Single line updated: "${line}" -> "${newLine}"`);
      } else {
        // Multi-line change
        const startLineText = lines[startLine]?.slice(0, startCol) || "";
        const endLineText = lines[endLine]?.slice(endCol) || "";
        const newText = startLineText + change.text + endLineText;

        // Replace all affected lines with the new text
        lines.splice(startLine, endLine - startLine + 1, newText);
        console.log(`[applyDeltaChanges] Multi-line updated: lines ${startLine}-${endLine}`);
      }
    } else if (change.line !== undefined) {
      // Custom format: { line, column, oldText, newText }
      const lineIndex = change.line;
      const line = lines[lineIndex] || "";
      const column = change.column || 0;

      console.log(`[applyDeltaChanges] Custom format: line=${lineIndex}, column=${column}`);

      if (line) {
        const newLine =
          line.slice(0, column) +
          change.newText +
          line.slice(column + (change.oldText?.length || 0));
        lines[lineIndex] = newLine;
        console.log(`[applyDeltaChanges] Line updated: "${line}" -> "${newLine}"`);
      }
    }
  });

  const result = lines.join("\n");
  console.log("[applyDeltaChanges] Final content length:", result.length);
  return result;
};

// Initialize socket handlers
export const setupSocketHandlers = (socket) => {
  console.log(`[Socket.io] Initializing socket handlers for socket: ${socket.id}`);

  // Send connection confirmation
  socket.emit("connected", { message: "Connected to Socket.io server", socketId: socket.id });

  // ============ FILE OPERATIONS ============

  // Fetch file content
  socket.on("fetchContent", async ({ repliId, filePath }, callback) => {
      console.log("\n=== [fetchContent] Event Received ===");
      console.log("[fetchContent] repliId:", repliId);
      console.log("[fetchContent] filePath:", filePath);

      try {
        console.log("[fetchContent] Step 1: Getting local file path");
        const fullPath = getLocalFilePath(repliId, filePath);
        console.log("[fetchContent] Full path:", fullPath);

        // Check if file exists locally
        console.log("[fetchContent] Step 2: Checking if file exists locally");
        if (fs.existsSync(fullPath)) {
          console.log("[fetchContent] ✓ File exists locally, reading");
          const content = fs.readFileSync(fullPath, "utf-8");
          console.log("[fetchContent] Content length:", content.length);
          callback({ success: true, content });
          console.log("[fetchContent] ✓ Content sent\n");
        } else {
          console.log("[fetchContent] File not found locally, fetching from S3");
          console.log("[fetchContent] Step 3: Fetching from S3");
          const content = await getFileFromS3(bucketName, repliId, filePath);
          console.log("[fetchContent] ✓ Fetched from S3, length:", content.length);
          
          console.log("[fetchContent] Step 4: Caching locally");
          ensureTmpDir(repliId);
          fs.writeFileSync(fullPath, content, "utf-8");
          console.log("[fetchContent] ✓ Cached locally");
          
          callback({ success: true, content });
          console.log("[fetchContent] ✓ Content sent\n");
        }
      } catch (error) {
        console.error("[fetchContent] ✗ Error:", error.message);
        callback({ success: false, error: error.message });
      }
    });

  // Update file content with delta changes (write locally + sync to S3)
  socket.on("updateContent", async ({ repliId, filePath, changes }, callback) => {
      console.log("\n=== [updateContent] Event Received ===");
      console.log("[updateContent] repliId:", repliId);
      console.log("[updateContent] filePath:", filePath);
      console.log("[updateContent] changes count:", changes?.length || 0);
      console.log("[updateContent] changes:", JSON.stringify(changes, null, 2));

      try {
        console.log("[updateContent] Step 1: Ensuring tmp directory");
        ensureTmpDir(repliId);

        console.log("[updateContent] Step 2: Getting local file path");
        const fullPath = getLocalFilePath(repliId, filePath);
        console.log("[updateContent] Full path:", fullPath);

        // Ensure parent directory exists
        const dir = path.dirname(fullPath);
        console.log("[updateContent] Step 3: Ensuring parent directory exists:", dir);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
          console.log("[updateContent] Directory created");
        }

        // Read current file content
        console.log("[updateContent] Step 4: Reading current file content");
        let currentContent = "";
        if (fs.existsSync(fullPath)) {
          currentContent = fs.readFileSync(fullPath, "utf-8");
          console.log("[updateContent] File exists. Current content length:", currentContent.length);
          console.log("[updateContent] Current content preview:", currentContent.substring(0, 100));
        } else {
          console.log("[updateContent] File does not exist, starting with empty content");
        }

        // Apply delta changes
        console.log("[updateContent] Step 5: Applying delta changes");
        const updatedContent = applyDeltaChanges(currentContent, changes);
        console.log("[updateContent] Updated content length:", updatedContent.length);
        console.log("[updateContent] Updated content preview:", updatedContent.substring(0, 100));

        // Write updated content to local tmp
        console.log("[updateContent] Step 6: Writing to local file");
        fs.writeFileSync(fullPath, updatedContent, "utf-8");
        console.log("[updateContent] ✓ Local file written successfully");

        // Sync to S3 (async, don't wait)
        console.log("[updateContent] Step 7: Syncing to S3 (async)");
        saveFileToS3(bucketName, repliId, filePath, updatedContent)
          .then(() => {
            console.log("[updateContent] ✓ S3 sync successful");
          })
          .catch((err) => {
            console.error("[updateContent] ✗ Error syncing to S3:", err);
          });

        console.log("[updateContent] Step 8: Sending callback");
        callback({ success: true, message: "File updated", content: updatedContent });
        console.log("[updateContent] ✓ Callback sent\n");
      } catch (error) {
        console.error("[updateContent] ✗ Error:", error);
        callback({ success: false, error: error.message });
      }
    });

  // Create new file
  socket.on("createFile", async ({ repliId, filePath, content = "" }, callback) => {
      console.log("\n=== [createFile] Event Received ===");
      console.log("[createFile] repliId:", repliId);
      console.log("[createFile] filePath:", filePath);
      console.log("[createFile] content length:", content.length);

      try {
        console.log("[createFile] Step 1: Ensuring tmp directory");
        ensureTmpDir(repliId);
        const fullPath = getLocalFilePath(repliId, filePath);

        // Ensure parent directory exists
        const dir = path.dirname(fullPath);
        console.log("[createFile] Step 2: Ensuring parent directory:", dir);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
          console.log("[createFile] Directory created");
        }

        // Check if file already exists
        console.log("[createFile] Step 3: Checking if file already exists");
        if (fs.existsSync(fullPath)) {
          console.log("[createFile] ✗ File already exists");
          callback({ success: false, error: "File already exists" });
          return;
        }

        // Create file locally
        console.log("[createFile] Step 4: Creating file locally");
        fs.writeFileSync(fullPath, content, "utf-8");
        console.log("[createFile] ✓ File created locally");

        // Save to S3
        console.log("[createFile] Step 5: Saving to S3");
        await saveFileToS3(bucketName, repliId, filePath, content);
        console.log("[createFile] ✓ Saved to S3");

        callback({ success: true, message: "File created" });
        console.log("[createFile] ✓ Callback sent\n");
      } catch (error) {
        console.error("[createFile] ✗ Error:", error.message);
        callback({ success: false, error: error.message });
      }
    });

  // Delete file
  socket.on("deleteFile", async ({ repliId, filePath }, callback) => {
      try {
        const fullPath = getLocalFilePath(repliId, filePath);

        // Delete local file
        if (fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
        }

        // Delete from S3
        await deleteFileFromS3(bucketName, repliId, filePath);

        callback({ success: true, message: "File deleted" });
      } catch (error) {
        console.error("Error deleting file:", error);
        callback({ success: false, error: error.message });
      }
    });

  // Rename file
  socket.on("renameFile", async ({ repliId, oldPath, newPath }, callback) => {
      try {
        const oldFullPath = getLocalFilePath(repliId, oldPath);
        const newFullPath = getLocalFilePath(repliId, newPath);

        // Ensure new parent directory exists
        const newDir = path.dirname(newFullPath);
        if (!fs.existsSync(newDir)) {
          fs.mkdirSync(newDir, { recursive: true });
        }

        // Rename locally
        if (fs.existsSync(oldFullPath)) {
          fs.renameSync(oldFullPath, newFullPath);
        }

        // Rename in S3
        await renameFileInS3(bucketName, repliId, oldPath, newPath);

        callback({ success: true, message: "File renamed" });
      } catch (error) {
        console.error("Error renaming file:", error);
        callback({ success: false, error: error.message });
      }
    });

  // ============ FOLDER OPERATIONS ============

  // Fetch folder structure
  socket.on("fetchFolderStructure", async ({ repliId, folderPath = "" }, callback) => {
      console.log("\n=== [fetchFolderStructure] Event Received ===");
      console.log("[fetchFolderStructure] repliId:", repliId);
      console.log("[fetchFolderStructure] folderPath:", folderPath || "(root)");

      try {
        console.log("[fetchFolderStructure] Step 1: Fetching from S3");
        const structure = await getFolderStructureFromS3(
          bucketName,
          repliId,
          folderPath
        );
        console.log("[fetchFolderStructure] ✓ Fetched items:", structure.length);

        // Filter out node_modules
        console.log("[fetchFolderStructure] Step 2: Filtering node_modules");
        const filtered = structure.filter((item) => item.name !== "node_modules");
        console.log("[fetchFolderStructure] ✓ After filter:", filtered.length);

        callback({ success: true, structure: filtered });
        console.log("[fetchFolderStructure] ✓ Callback sent\n");
      } catch (error) {
        console.error("[fetchFolderStructure] ✗ Error:", error.message);
        callback({ success: false, error: error.message });
      }
    });

  // Create folder
  socket.on("createFolder", async ({ repliId, folderPath }, callback) => {
      try {
        ensureTmpDir(repliId);
        const fullPath = getLocalFilePath(repliId, folderPath);

        // Create folder locally
        if (!fs.existsSync(fullPath)) {
          fs.mkdirSync(fullPath, { recursive: true });
        }

        // Create .gitkeep in S3 to preserve empty folder
        const gitkeepPath = path.join(folderPath, ".gitkeep");
        await saveFileToS3(bucketName, repliId, gitkeepPath, "");

        callback({ success: true, message: "Folder created" });
      } catch (error) {
        console.error("Error creating folder:", error);
        callback({ success: false, error: error.message });
      }
    });

  // Delete folder
  socket.on("deleteFolder", async ({ repliId, folderPath }, callback) => {
      try {
        const fullPath = getLocalFilePath(repliId, folderPath);

        // Delete local folder
        if (fs.existsSync(fullPath)) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }

        // Delete from S3
        await deleteFolderFromS3(bucketName, repliId, folderPath);

        callback({ success: true, message: "Folder deleted" });
      } catch (error) {
        console.error("Error deleting folder:", error);
        callback({ success: false, error: error.message });
      }
    });

  // Rename folder
  socket.on("renameFolder", async ({ repliId, oldPath, newPath }, callback) => {
      try {
        const oldFullPath = getLocalFilePath(repliId, oldPath);
        const newFullPath = getLocalFilePath(repliId, newPath);

        // Rename locally
        if (fs.existsSync(oldFullPath)) {
          fs.renameSync(oldFullPath, newFullPath);
        }

        // Since we're renaming, we need to copy all files to new location and delete old
        const oldPrefix = `replit-demo-project/userProjects/${repliId}/${oldPath}`;
        const newPrefix = `replit-demo-project/userProjects/${repliId}/${newPath}`;

        // This is handled by similar logic to renameFile but for all files in folder
        // For simplicity, delete and recreate is an option, or implement batch rename
        callback({ success: true, message: "Folder renamed" });
      } catch (error) {
        console.error("Error renaming folder:", error);
        callback({ success: false, error: error.message });
      }
    });

  // ============ PROJECT INITIALIZATION ============

  // Load entire project from S3 to local tmp
  socket.on("loadProject", async ({ repliId }, callback) => {
      console.log("\n=== [loadProject] Event Received ===");
      console.log("[loadProject] repliId:", repliId);
      
      try {
        console.log("[loadProject] Step 1: Ensuring tmp directory");
        ensureTmpDir(repliId);

        console.log("[loadProject] Step 2: Fetching folder structure from S3");
        const structure = await getFolderStructureFromS3(bucketName, repliId, "");
        console.log("[loadProject] ✓ Fetched structure items:", structure.length);

        // Recursively load all files (excluding node_modules)
        let filesLoaded = 0;
        let foldersLoaded = 0;

        const loadFilesRecursively = async (items, basePath = "") => {
          for (const item of items) {
            if (item.type === "file" && item.name !== ".gitkeep") {
              try {
                console.log("[loadProject] Loading file:", item.path);
                const content = await getFileFromS3(
                  bucketName,
                  repliId,
                  item.path
                );
                const fullPath = path.join(TMP_BASE_PATH, repliId, item.path);
                const dir = path.dirname(fullPath);

                if (!fs.existsSync(dir)) {
                  fs.mkdirSync(dir, { recursive: true });
                }

                fs.writeFileSync(fullPath, content, "utf-8");
                filesLoaded++;
                console.log(`[loadProject] ✓ File loaded: ${item.path}`);
              } catch (err) {
                console.error(`[loadProject] ✗ Error loading file ${item.path}:`, err.message);
              }
            } else if (item.type === "folder") {
              foldersLoaded++;
              console.log("[loadProject] Loading folder:", item.path);
              const subStructure = await getFolderStructureFromS3(
                bucketName,
                repliId,
                item.path
              );
              await loadFilesRecursively(subStructure, item.path);
            }
          }
        };

        console.log("[loadProject] Step 3: Recursively loading files and folders");
        await loadFilesRecursively(structure);

        console.log("[loadProject] ✓ Project loaded!");
        console.log("[loadProject] Files loaded:", filesLoaded);
        console.log("[loadProject] Folders loaded:", foldersLoaded);

        callback({ success: true, message: "Project loaded", files: filesLoaded, folders: foldersLoaded });
        console.log("[loadProject] ✓ Callback sent\n");
      } catch (error) {
        console.error("[loadProject] ✗ Error:", error.message);
        callback({ success: false, error: error.message });
      }
  });

  // ============ CLEANUP ============

  socket.on("disconnect", () => {
    console.log("\n╔════════════════════════════════════════════════════════╗");
    console.log("║ ✗ USER DISCONNECTED                                   ║");
    console.log("║ Socket ID:", socket.id.substring(0, 40), "...", "           ║");
    console.log("╚════════════════════════════════════════════════════════╝\n");
    // Optional: Clean up tmp files after disconnect
    // You might want to keep them for a while or implement auto-cleanup
  });
};
