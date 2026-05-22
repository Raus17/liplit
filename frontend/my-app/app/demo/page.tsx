"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { getSocket } from "@/lib/socket";
import FileExplorer from "@/components/FileExplorer";
import CodeEditor from "@/components/CodeEditor";
import Terminal from "@/components/Terminal";
import Loader from "@/components/Loader";
import styles from "./demo.module.css";

export default function DemoPage() {
  const searchParams = useSearchParams();
  const [repliId, setRepliId] = useState("");
  const [selectedFile, setSelectedFile] = useState<string | undefined>();
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceStatus, setWorkspaceStatus] = useState("Initializing workspace session...");
  const [exposedUrl, setExposedUrl] = useState<string | null>(null);
  const [exposing, setExposing] = useState(false);

  useEffect(() => {
    // Get the repli ID from localStorage or URL params
    const id = searchParams.get("id") || localStorage.getItem("projectId");
    if (id) {
      setRepliId(id);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!repliId) return;

    const socket = getSocket();
    setWorkspaceLoading(true);
    setWorkspaceStatus("Spinning up workspace pod...");

    console.log(`[DemoPage] Emitting init event for repliId: ${repliId}`);
    socket.emit("init", { repliId }, (response: any) => {
      console.log("[DemoPage] Session init response:", response);
      if (response.success) {
        setWorkspaceStatus(response.message || "✓ Workspace ready");
        setWorkspaceLoading(false);
      } else {
        setWorkspaceStatus(`✗ Error: ${response.error || "Failed to start workspace pod"}`);
      }
    });

    // Listen for port-exposed events
    socket.on("port-exposed", (data: any) => {
      console.log("[DemoPage] Port exposed:", data);
      setExposedUrl(data.url);
      setExposing(false);
    });

    return () => {
      socket.off("port-exposed");
    };
  }, [repliId]);

  const handleExposePort = () => {
    if (!repliId) {
      alert("Error: repliId not found. Please refresh the page.");
      return;
    }
    
    setExposing(true);
    const socket = getSocket();
    
    console.log(`[DemoPage] Emitting expose-port for repliId: ${repliId}`);
    socket.emit("expose-port", { repliId, port: 3000 }, (response: any) => {
      console.log("[DemoPage] Expose port response:", response);
      if (response.success) {
        setExposedUrl(response.url);
        setExposing(false);
      } else {
        alert(`Failed to expose port: ${response.error}`);
        setExposing(false);
      }
    });
  };

  if (!repliId || workspaceLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loaderContainer}>
          <Loader message={workspaceStatus} size="large" />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarContent}>
          <span className={styles.status}>{workspaceStatus}</span>
          <button
            className={styles.exposeButton}
            onClick={handleExposePort}
            disabled={workspaceLoading || exposing || !!exposedUrl}
            title={workspaceLoading ? "Waiting for workspace..." : exposedUrl ? "Port already exposed" : "Click to expose your app"}
          >
            {exposing ? "Exposing..." : exposedUrl ? "✓ Exposed" : "Expose Port"}
          </button>
          {exposedUrl && (
            <a
              href={exposedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.urlLink}
            >
              {exposedUrl}
            </a>
          )}
        </div>
      </div>
      <div className={styles.workspaceContent}>
        <div className={styles.sidebar}>
          <FileExplorer
            repliId={repliId}
            onSelectFile={setSelectedFile}
            selectedFile={selectedFile}
          />
        </div>
        <div className={styles.mainContent}>
          <div className={styles.editor}>
            <CodeEditor
              repliId={repliId}
              filePath={selectedFile}
              debounceDelay={500}
            />
          </div>
          <div className={styles.terminal}>
            <Terminal repliId={repliId} />
          </div>
        </div>
      </div>
    </div>
  );
}
