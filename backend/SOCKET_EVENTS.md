# Socket.io Events Documentation

## Overview
This backend uses Socket.io to handle real-time file and folder operations for a Replit clone. All operations are stored locally in `/tmp/{repliId}/` and synced to S3 with debouncing (to be added on frontend).

## File Operations

### 1. `fetchContent` - Read File
**Frontend → Backend**
```javascript
socket.emit("fetchContent", {
  repliId: "user-project-id",
  filePath: "path/to/file.js"
}, (response) => {
  // response = { success: true, content: "file content" }
  // or { success: false, error: "error message" }
});
```
- Reads file from local tmp first
- If not found locally, fetches from S3 and caches locally
- Perfect for Monaco Editor content loading

---

### 2. `updateContent` - Update File (Delta Changes)
**Frontend → Backend**
```javascript
// Option A: Monaco Editor format (recommended with Monaco)
socket.emit("updateContent", {
  repliId: "user-project-id",
  filePath: "path/to/file.js",
  changes: [
    {
      range: {
        startLineNumber: 5,
        startColumn: 10,
        endLineNumber: 5,
        endColumn: 15
      },
      text: "newText"
    }
  ]
}, (response) => {
  // response = { success: true, message: "File updated", content: "full updated content" }
});

// Option B: Simple custom format
socket.emit("updateContent", {
  repliId: "user-project-id",
  filePath: "path/to/file.js",
  changes: [
    {
      line: 4,           // 0-indexed line number
      column: 9,         // 0-indexed column number
      oldText: "hello",
      newText: "world"
    }
  ]
}, (response) => {
  // response = { success: true, message: "File updated", content: "full updated content" }
});
```
- **Sends only the changes (delta)**, not the entire file
- Supports Monaco Editor format (lines 1-indexed, columns 1-indexed)
- Supports custom format (0-indexed)
- Saves locally immediately (fast)
- Syncs to S3 asynchronously (non-blocking)
- **Add debounce on frontend** (e.g., 2-3 seconds) before emitting
- Returns updated content so frontend can verify changes were applied

---

### 3. `createFile` - Create New File
**Frontend → Backend**
```javascript
socket.emit("createFile", {
  repliId: "user-project-id",
  filePath: "path/to/newfile.js",
  content: "" // optional, default is empty string
}, (response) => {
  // response = { success: true, message: "File created" }
});
```
- Creates file locally first
- Saves to S3
- Returns error if file already exists

---

### 4. `deleteFile` - Delete File
**Frontend → Backend**
```javascript
socket.emit("deleteFile", {
  repliId: "user-project-id",
  filePath: "path/to/file.js"
}, (response) => {
  // response = { success: true, message: "File deleted" }
});
```
- Deletes from local tmp
- Deletes from S3

---

### 5. `renameFile` - Rename/Move File
**Frontend → Backend**
```javascript
socket.emit("renameFile", {
  repliId: "user-project-id",
  oldPath: "path/to/oldname.js",
  newPath: "path/to/newname.js"
}, (response) => {
  // response = { success: true, message: "File renamed" }
});
```
- Renames locally
- Copies to S3 and deletes old file
- Supports moving files to different folders

---

## Folder Operations

### 6. `fetchFolderStructure` - Get Folder Tree
**Frontend → Backend**
```javascript
socket.emit("fetchFolderStructure", {
  repliId: "user-project-id",
  folderPath: "path/to/folder" // optional, default is root
}, (response) => {
  // response = {
  //   success: true,
  //   structure: [
  //     { name: "folder1", type: "folder", path: "folder1/" },
  //     { name: "file1.js", type: "file", path: "file1.js", size: 1024 }
  //   ]
  // }
});
```
- Returns folder structure from S3
- Automatically filters out `node_modules/`
- Perfect for React Arborist component
- Includes file size for display

---

### 7. `createFolder` - Create New Folder
**Frontend → Backend**
```javascript
socket.emit("createFolder", {
  repliId: "user-project-id",
  folderPath: "path/to/newfolder"
}, (response) => {
  // response = { success: true, message: "Folder created" }
});
```
- Creates folder locally
- Creates `.gitkeep` file in S3 to preserve folder structure

---

### 8. `deleteFolder` - Delete Folder
**Frontend → Backend**
```javascript
socket.emit("deleteFolder", {
  repliId: "user-project-id",
  folderPath: "path/to/folder"
}, (response) => {
  // response = { success: true, message: "Folder deleted" }
});
```
- Recursively deletes folder locally
- Recursively deletes all files in folder from S3

---

### 9. `renameFolder` - Rename Folder
**Frontend → Backend**
```javascript
socket.emit("renameFolder", {
  repliId: "user-project-id",
  oldPath: "path/to/oldfolder",
  newPath: "path/to/newfolder"
}, (response) => {
  // response = { success: true, message: "Folder renamed" }
});
```
- Renames folder locally
- Renames in S3 (batch operation)

---

## Project Management

### 10. `loadProject` - Load Entire Project
**Frontend → Backend**
```javascript
socket.emit("loadProject", {
  repliId: "user-project-id"
}, (response) => {
  // response = { success: true, message: "Project loaded" }
});
```
- Call this when user opens a project
- Downloads all files from S3 to local tmp cache
- Automatically filters out `node_modules/`
- Recursively loads all folders and files
- **Lazy loads node_modules on demand** (restore from package.json)

---

## Frontend Integration Example (React + Monaco)

```javascript
import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import MonacoEditor from "@monaco-editor/react";
import Arborist from "react-arborist";

const ReplEditor = ({ repliId }) => {
  const [socket, setSocket] = useState(null);
  const [currentFile, setCurrentFile] = useState(null);
  const [fileContent, setFileContent] = useState("");
  const [folderStructure, setFolderStructure] = useState([]);
  const updateTimeoutRef = useRef(null);
  const editorRef = useRef(null);

  useEffect(() => {
    const newSocket = io("http://localhost:5000");
    setSocket(newSocket);

    // Load project when component mounts
    newSocket.emit("loadProject", { repliId }, (response) => {
      if (response.success) {
        fetchFolderStructure();
      }
    });

    return () => newSocket.close();
  }, [repliId]);

  const fetchFolderStructure = () => {
    if (!socket) return;

    socket.emit("fetchFolderStructure", { repliId }, (response) => {
      if (response.success) {
        setFolderStructure(response.structure);
      }
    });
  };

  const handleFileSelect = (filePath) => {
    if (!socket) return;

    socket.emit("fetchContent", { repliId, filePath }, (response) => {
      if (response.success) {
        setCurrentFile(filePath);
        setFileContent(response.content);
      }
    });
  };

  // Handle editor changes with debounce
  const handleEditorChange = (value, event) => {
    setFileContent(value);

    // Clear previous timeout
    if (updateTimeoutRef.current) {
      clearTimeout(updateTimeoutRef.current);
    }

    // Debounce: wait 2-3 seconds before sending changes
    updateTimeoutRef.current = setTimeout(() => {
      if (!socket || !currentFile || !event.changes) return;

      // Convert Monaco changes to backend format
      const changes = event.changes.map((change) => ({
        range: {
          startLineNumber: change.range.startLineNumber,
          startColumn: change.range.startColumn,
          endLineNumber: change.range.endLineNumber,
          endColumn: change.range.endColumn,
        },
        text: change.text,
      }));

      // Send only the delta changes to backend
      socket.emit(
        "updateContent",
        {
          repliId,
          filePath: currentFile,
          changes, // Only send what changed
        },
        (response) => {
          if (!response.success) {
            console.error("Error updating file:", response.error);
          } else {
            console.log("File synced to S3");
          }
        }
      );
    }, 2000); // 2 second debounce
  };

  const handleEditorMount = (editor, monaco) => {
    editorRef.current = editor;
  };

  return (
    <div style={{ display: "flex", height: "100vh" }}>
      {/* React Arborist for folder structure */}
      <div style={{ width: "20%", borderRight: "1px solid #ccc", overflow: "auto" }}>
        <h3>Project Files</h3>
        <Arborist 
          data={folderStructure} 
          onSelect={(node) => {
            if (node.type === "file") {
              handleFileSelect(node.path);
            }
          }} 
        />
      </div>

      {/* Monaco Editor for file content */}
      <div style={{ width: "80%" }}>
        <div style={{ paddingLeft: "20px", backgroundColor: "#f5f5f5", borderBottom: "1px solid #ccc" }}>
          <p>Editing: {currentFile || "No file selected"}</p>
        </div>
        <MonacoEditor
          height="100%"
          defaultLanguage="javascript"
          value={fileContent}
          onChange={handleEditorChange}
          onMount={handleEditorMount}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
          }}
        />
      </div>
    </div>
  );
};

export default ReplEditor;
```

**Key Points:**
- Monaco Editor `onChange` event includes `event.changes` array with all delta changes
- Each change has `range` (start/end line/column) and `text` (what was inserted/replaced)
- **Debounce with setTimeout**: waits 2-3 seconds before sending changes
- Only the **delta changes** are sent to backend (not entire file content)
- Backend applies patches and syncs to S3
- Returns updated content for verification

---

## Error Handling

All socket callbacks return:
```javascript
{
  success: true/false,
  message: "operation message", // if success
  error: "error message"        // if failed
}
```

Handle errors on frontend:
```javascript
socket.emit("fetchContent", { repliId, filePath }, (response) => {
  if (!response.success) {
    console.error("Error:", response.error);
    showNotification(response.error);
  } else {
    // Handle success
  }
});
```

---

## Node Modules Lazy Loading

Node modules are excluded from all operations by default. To restore them:

**On Frontend - When files need node_modules:**
```javascript
// Send request to backend to install dependencies
fetch(`/api/projects/${repliId}/install-dependencies`, {
  method: "POST"
});
```

**On Backend - Create this endpoint:**
```javascript
app.post("/api/projects/:repliId/install-dependencies", async (req, res) => {
  const { repliId } = req.params;
  const projectPath = path.join(TMP_BASE_PATH, repliId);
  
  // Run npm install
  exec(`npm install`, { cwd: projectPath }, (error, stdout, stderr) => {
    if (error) {
      res.status(500).json({ error: "Failed to install dependencies" });
    } else {
      res.json({ success: true, message: "Dependencies installed" });
    }
  });
});
```

---

## Storage Flow

```
Frontend Edit → updateContent Event → 
  Save Locally (/tmp/{repliId}/) → 
    Async Sync to S3 (replit-demo-project/userProjects/{repliId}/)
```

This ensures fast UI response while maintaining S3 as source of truth.
