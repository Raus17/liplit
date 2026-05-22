"use client";

import React, { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";
import Loader from "./Loader";
import styles from "./FileExplorer.module.css";

interface FileItem {
  name: string;
  type: "file" | "folder";
  path: string;
  size?: number;
}

interface FileExplorerProps {
  repliId: string;
  onSelectFile: (filePath: string) => void;
  selectedFile?: string;
}

const FileExplorer: React.FC<FileExplorerProps> = ({
  repliId,
  onSelectFile,
  selectedFile,
}) => {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    new Set()
  );
  const [loading, setLoading] = useState(false);
  const [loadingFolders, setLoadingFolders] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchFolderStructure("");
  }, [repliId]);

  const fetchFolderStructure = (folderPath: string) => {
    const socket = getSocket();

    setLoadingFolders((prev) => new Set([...prev, folderPath]));
    if (!folderPath) setLoading(true);

    console.log(`Fetching folder structure for: ${folderPath || "root"} (repliId: ${repliId})`);
    socket.emit(
      "fetchFolderStructure",
      { repliId, folderPath: folderPath || "" },
      (response: { success: boolean; structure?: FileItem[]; error?: string }) => {
        console.log(`Received structure for ${folderPath || "root"}:`, response);
        if (response.success) {
          setFiles(response.structure || []);
        } else {
          console.error("Failed to fetch folder structure:", response.error);
        }
        setLoadingFolders((prev) => {
          const newSet = new Set(prev);
          newSet.delete(folderPath);
          return newSet;
        });
        if (!folderPath) setLoading(false);
      }
    );
  };

  const handleFolderClick = (folderPath: string) => {
    setExpandedFolders((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(folderPath)) {
        newSet.delete(folderPath);
      } else {
        newSet.add(folderPath);
        fetchFolderStructure(folderPath);
      }
      return newSet;
    });
  };

  const handleFileClick = (filePath: string) => {
    onSelectFile(filePath);
  };

  const renderFileTree = (items: FileItem[], depth: number = 0): React.ReactNode[] => {
    return items.map((item) => (
      <div key={item.path} style={{ paddingLeft: `${depth * 16}px` }}>
        <div
          className={`${styles.fileItem} ${
            selectedFile === item.path ? styles.selected : ""
          }`}
          onClick={() =>
            item.type === "folder"
              ? handleFolderClick(item.path)
              : handleFileClick(item.path)
          }
          title={item.path}
        >
          <span className={styles.icon}>
            {item.type === "folder"
              ? expandedFolders.has(item.path)
                ? "📂"
                : "📁"
              : getFileIcon(item.name)}
          </span>
          <span className={styles.name}>{item.name}</span>
          {loadingFolders.has(item.path) && (
            <span className={styles.itemLoader}>⏳</span>
          )}
        </div>
      </div>
    ));
  };

  const getFileIcon = (fileName: string): string => {
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    const icons: { [key: string]: string } = {
      js: "📄",
      ts: "📘",
      tsx: "⚛️",
      jsx: "⚛️",
      json: "🔧",
      css: "🎨",
      html: "🌐",
      md: "📝",
      txt: "📋",
    };
    return icons[ext] || "📄";
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.header}>
          <h3 className={styles.title}>Files</h3>
        </div>
        <div className={styles.loaderContainer}>
          <Loader message="Fetching files..." size="small" />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.title}>Files</h3>
      </div>
      <div className={styles.fileTree}>
        {files.length === 0 ? (
          <p className={styles.empty}>No files found</p>
        ) : (
          renderFileTree(files)
        )}
      </div>
    </div>
  );
};

export default FileExplorer;
