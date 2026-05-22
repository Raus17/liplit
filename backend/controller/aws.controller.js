import {
  S3Client,
  CopyObjectCommand,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import dotenv from "dotenv";

dotenv.config();

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const copyS3Folder = async (req, res) => {
  // The source prefix includes the user-provided template type.
  const { templateType, id } = req.body; 
  console.log("Backend: Received copyS3Folder request", { templateType, id });

  if (!templateType || !id) {
    console.log("Backend: Missing templateType or id");
    return res.status(400).json({ error: "Template type and ID are required" });
  }

  const sourcePrefix = `replit-demo-project/templates/${templateType}-template/`;
  const destinationPrefix = `replit-demo-project/userProjects/${id}/`;

  const bucketName = process.env.S3_BUCKET;
  let continuationToken = null;

  try {
    do {
      const listParams = {
        Bucket: bucketName,
        Prefix: sourcePrefix,
        ContinuationToken: continuationToken,
      };

      const listedObjects = await s3Client.send(new ListObjectsV2Command(listParams));
      console.log("Backend: Listed objects count:", listedObjects.Contents?.length || 0);

      if (!listedObjects.Contents || listedObjects.Contents.length === 0) {
        console.log("Backend: No objects found for prefix:", sourcePrefix);
        return res.status(404).json({ error: "No objects found in the source prefix" });
      }

      for (const object of listedObjects.Contents) {
        if (!object.Key) continue;

        const destinationKey = object.Key.replace(sourcePrefix, destinationPrefix);
        const copyParams = {
          Bucket: bucketName,
          CopySource: `${bucketName}/${object.Key}`,
          Key: destinationKey,
        };

        // console.log(copyParams);

        await s3Client.send(new CopyObjectCommand(copyParams));
        console.log(`Copied ${object.Key} to ${destinationKey}`);
      }

      continuationToken = listedObjects.NextContinuationToken;
    } while (continuationToken);

    res.status(200).json({ message: "Folder copied successfully" });
  } catch (error) {
    console.error("Error copying folder:", error);
    res.status(500).json({ error: "Failed to copy folder" });
  }
};

// Socket.io handlers for file operations

// Get file content from S3
export const getFileFromS3 = async (bucketName, repliId, filePath) => {
  try {
    const key = `replit-demo-project/userProjects/${repliId}/${filePath}`;
    const params = {
      Bucket: bucketName,
      Key: key,
    };

    const data = await s3Client.send(new GetObjectCommand(params));
    const content = await data.Body.transformToString("utf-8");
    console.log(`File retrieved from S3: ${key} , Content: ${content}`);
    return content;
  } catch (error) {
    console.error("Error getting file from S3:", error);
    throw error;
  }
};

// Save file content to S3
export const saveFileToS3 = async (bucketName, repliId, filePath, content) => {
  try {
    const key = `replit-demo-project/userProjects/${repliId}/${filePath}`;
    const params = {
      Bucket: bucketName,
      Key: key,
      Body: content,
      ContentType: getFileType(filePath),
    };
    console.log(params)

    await s3Client.send(new PutObjectCommand(params));
    console.log(`File saved to S3: ${key}`);
    return { success: true };
  } catch (error) {
    console.error("Error saving file to S3:", error);
    throw error;
  }
};

// Delete file from S3
export const deleteFileFromS3 = async (bucketName, repliId, filePath) => {
  try {
    const key = `replit-demo-project/userProjects/${repliId}/${filePath}`;
    const params = {
      Bucket: bucketName,
      Key: key,
    };

    await s3Client.send(new DeleteObjectCommand(params));
    console.log(`File deleted from S3: ${key}`);
    return { success: true };
  } catch (error) {
    console.error("Error deleting file from S3:", error);
    throw error;
  }
};

// Rename/Move file in S3
export const renameFileInS3 = async (bucketName, repliId, oldPath, newPath) => {
  try {
    const oldKey = `replit-demo-project/userProjects/${repliId}/${oldPath}`;
    const newKey = `replit-demo-project/userProjects/${repliId}/${newPath}`;

    // Copy to new location
    const copyParams = {
      Bucket: bucketName,
      CopySource: `${bucketName}/${oldKey}`,
      Key: newKey,
    };

    await s3Client.send(new CopyObjectCommand(copyParams));

    // Delete old file
    const deleteParams = {
      Bucket: bucketName,
      Key: oldKey,
    };

    await s3Client.send(new DeleteObjectCommand(deleteParams));
    console.log(`File renamed in S3: ${oldKey} -> ${newKey}`);
    return { success: true };
  } catch (error) {
    console.error("Error renaming file in S3:", error);
    throw error;
  }
};

// Get folder structure from S3
export const getFolderStructureFromS3 = async (bucketName, repliId, prefix = "") => {
  try {
    const prefixPath = `replit-demo-project/userProjects/${repliId}/${prefix}`;
    console.log("Backend: Fetching folder structure from S3 for prefix:", prefixPath);
    const params = {
      Bucket: bucketName,
      Prefix: prefixPath,
      Delimiter: "/",
    };

    const data = await s3Client.send(new ListObjectsV2Command(params));

    const folders = (data.CommonPrefixes || []).map((p) => ({
      name: p.Prefix.split("/").filter(Boolean).pop(),
      type: "folder",
      path: p.Prefix.replace(`replit-demo-project/userProjects/${repliId}/`, ""),
    }));

    const files = (data.Contents || [])
      .filter((obj) => obj.Key !== prefixPath)
      .map((obj) => ({
        name: obj.Key.split("/").pop(),
        type: "file",
        path: obj.Key.replace(`replit-demo-project/userProjects/${repliId}/`, ""),
        size: obj.Size,
      }));

    console.log(`Backend: Found ${folders.length} folders and ${files.length} files`);
    return [...folders, ...files];
  } catch (error) {
    console.error("Error getting folder structure from S3:", error);
    throw error;
  }
};

// Delete folder from S3
export const deleteFolderFromS3 = async (bucketName, repliId, folderPath) => {
  try {
    const prefix = `replit-demo-project/userProjects/${repliId}/${folderPath}${!folderPath.endsWith("/") ? "/" : ""}`;
    let continuationToken = null;

    do {
      const listParams = {
        Bucket: bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      };

      const listedObjects = await s3Client.send(new ListObjectsV2Command(listParams));

      if (!listedObjects.Contents || listedObjects.Contents.length === 0) {
        break;
      }

      for (const obj of listedObjects.Contents) {
        const deleteParams = {
          Bucket: bucketName,
          Key: obj.Key,
        };
        await s3Client.send(new DeleteObjectCommand(deleteParams));
      }

      continuationToken = listedObjects.NextContinuationToken;
    } while (continuationToken);

    console.log(`Folder deleted from S3: ${prefix}`);
    return { success: true };
  } catch (error) {
    console.error("Error deleting folder from S3:", error);
    throw error;
  }
};

// Helper function to determine file type
const getFileType = (filePath) => {
  const ext = filePath.split(".").pop().toLowerCase();
  const mimeTypes = {
    js: "application/javascript",
    json: "application/json",
    html: "text/html",
    css: "text/css",
    txt: "text/plain",
    md: "text/markdown",
    ts: "text/typescript",
    jsx: "text/jsx",
    tsx: "text/tsx",
  };
  return mimeTypes[ext] || "application/octet-stream";
};

export { copyS3Folder };