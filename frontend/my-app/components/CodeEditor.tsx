"use client";

import React, { useEffect, useRef, useCallback, useState } from "react";
import Editor, { OnChange, OnMount } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { getSocket } from "@/lib/socket";
import Loader from "./Loader";
import styles from "./CodeEditor.module.css";

interface CodeEditorProps {
  repliId: string;
  filePath?: string;
  debounceDelay?: number;
}

const CodeEditor: React.FC<CodeEditorProps> = ({
  repliId,
  filePath,
  debounceDelay = 500,
}) => {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSavedContentRef = useRef<string>("");
  const isInitialLoadRef = useRef(true);

  // Fetch file content when filePath changes
  useEffect(() => {
    if (!filePath || !repliId) {
      setContent("");
      return;
    }

    const socket = getSocket();
    setLoading(true);
    isInitialLoadRef.current = true;

    console.log(`Fetching content for file: ${filePath} (repliId: ${repliId})`);
    socket.emit(
      "fetchContent",
      { repliId, filePath },
      (response: { success: boolean; content?: string; error?: string }) => {
        console.log(`Received content for ${filePath}:`, response.success ? "Success (length: " + (response.content?.length || 0) + ")" : "Error: " + response.error);
        if (response.success) {
          const fileContent = response.content || "";
          setContent(fileContent);
          lastSavedContentRef.current = fileContent;
          
          // Set the content in the editor
          if (editorRef.current) {
            editorRef.current.setValue(fileContent);
          }
        } else {
          console.error("Failed to fetch file content:", response.error);
          setContent("");
        }
        setLoading(false);
        isInitialLoadRef.current = false;
      }
    );
  }, [filePath, repliId]);

  // Handle editor changes with debounce
  const handleEditorChange: OnChange = useCallback(
    (value: string | undefined) => {
      const newValue = value || "";
      setContent(newValue);

      // Clear previous debounce timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      // Set new debounce timer
      debounceTimerRef.current = setTimeout(() => {
        if (newValue !== lastSavedContentRef.current && filePath && repliId) {
          const socket = getSocket();
          setSaving(true);

          // Get the full content to calculate changes
          const oldLines = lastSavedContentRef.current.split("\n");
          const newLines = newValue.split("\n");

          // Simple delta: just replace the whole content
          // In a production app, you'd calculate proper line-by-line diffs
          const changes = [
            {
              range: {
                startLineNumber: 1,
                startColumn: 1,
                endLineNumber: oldLines.length,
                endColumn: oldLines[oldLines.length - 1].length + 1,
              },
              text: newValue,
            },
          ];

          socket.emit(
            "updateContent",
            { repliId, filePath, changes },
            (response: { success: boolean; error?: string }) => {
              setSaving(false);
              if (response.success) {
                lastSavedContentRef.current = newValue;
                console.log("File saved:", filePath);
              } else {
                console.error("Failed to save file:", response.error);
              }
            }
          );
        }
      }, debounceDelay);
    },
    [filePath, repliId, debounceDelay]
  );

  const handleEditorMount: OnMount = useCallback((editor) => {
    editorRef.current = editor;
  }, []);

  const getLanguageFromFileName = (fileName: string): string => {
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    const languageMap: { [key: string]: string } = {
      js: "javascript",
      ts: "typescript",
      tsx: "typescript",
      jsx: "typescript",
      json: "json",
      css: "css",
      html: "html",
      md: "markdown",
      txt: "plaintext",
    };
    return languageMap[ext] || "plaintext";
  };

  const language = filePath ? getLanguageFromFileName(filePath) : "plaintext";

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.fileInfo}>
          {loading && <span className={styles.loading}>📂 Loading file...</span>}
          {!loading && saving && <span className={styles.saving}>💾 Saving...</span>}
          {!loading && !saving && filePath && (
            <>
              <span className={styles.icon}>📄</span>
              <span className={styles.fileName}>{filePath.split("/").pop()}</span>
            </>
          )}
          {!filePath && (
            <span className={styles.placeholder}>Select a file to edit</span>
          )}
        </div>
      </div>
      <div className={styles.editorContainer}>
        {loading ? (
          <div className={styles.loaderOverlay}>
            <Loader message="Loading file..." size="medium" />
          </div>
        ) : filePath ? (
          <>
            <Editor
              height="100%"
              defaultLanguage={getLanguageFromFileName(filePath)}
              language={getLanguageFromFileName(filePath)}
              value={content}
              onChange={handleEditorChange}
              onMount={handleEditorMount}
              theme="vs-dark"
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
                lineNumbers: "on",
                scrollBeyondLastLine: false,
                wordWrap: "on",
                autoIndent: "full",
                tabSize: 2,
                insertSpaces: true,
              }}
            />
            {saving && (
              <div className={styles.savingIndicator}>
                <div className={styles.savingDot}></div>
              </div>
            )}
          </>
        ) : (
          <div className={styles.placeholder}>
            Select a file from the explorer to view and edit
          </div>
        )}
      </div>
    </div>
  );
};

export default CodeEditor;
