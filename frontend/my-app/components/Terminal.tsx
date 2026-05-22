"use client";

import React, { useEffect, useRef, useState } from "react";
import { getSocket } from "@/lib/socket";
import styles from "./Terminal.module.css";
import "xterm/css/xterm.css";

interface TerminalProps {
  repliId: string;
}

const Terminal: React.FC<TerminalProps> = ({ repliId }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<any>(null);
  const [terminalId, setTerminalId] = useState<string | null>(null);
  const terminalIdRef = useRef<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const socketRef = useRef<any>(null);

  useEffect(() => {
    let termInstance: any = null;
    let fitAddonInstance: any = null;
    let isComponentMounted = true;
    
    // Connect socket
    const socket = getSocket();
    socketRef.current = socket;

    // Load xterm dynamically to avoid Next.js SSR issues
    const initTerminal = async () => {
      try {
        const { Terminal: XtermTerminal } = await import("xterm");
        const { FitAddon } = await import("xterm-addon-fit");

        if (!isComponentMounted || !containerRef.current) return;

        // Initialize xterm
        termInstance = new XtermTerminal({
          cursorBlink: true,
          cursorStyle: "block",
          theme: {
            background: "#1e1e1e",
            foreground: "#d4d4d4",
            cursor: "#aeafad",
            selectionBackground: "rgba(255, 255, 255, 0.15)",
            black: "#000000",
            red: "#cd3131",
            green: "#0dbc79",
            yellow: "#e5e510",
            blue: "#2472c8",
            magenta: "#bc3fbc",
            cyan: "#11a8cd",
            white: "#e5e5e5",
            brightBlack: "#666666",
            brightRed: "#f14c4c",
            brightGreen: "#23d18b",
            brightYellow: "#f5f543",
            brightBlue: "#3b8eea",
            brightMagenta: "#d670d6",
            brightCyan: "#29b8db",
            brightWhite: "#e5e5e5",
          },
          fontSize: 13,
          fontFamily: "Consolas, 'Courier New', monospace",
          lineHeight: 1.2,
          scrollback: 1000,
        });

        fitAddonInstance = new FitAddon();
        termInstance.loadAddon(fitAddonInstance);

        termInstance.open(containerRef.current);
        fitAddonInstance.fit();

        xtermRef.current = termInstance;

        // Welcome message
        termInstance.writeln("\x1b[1;36m📟 Terminal Emulator Initialized\x1b[0m");
        termInstance.writeln("Connecting to backend shell...");

        // Setup Socket and Terminal creation
        const connectAndCreate = () => {
          socket.emit(
            "terminal:create",
            { repliId, cols: termInstance.cols, rows: termInstance.rows },
            (response: any) => {
              if (!isComponentMounted) return;

              if (response.success) {
                console.log("Terminal created:", response.terminalId);
                setTerminalId(response.terminalId);
                terminalIdRef.current = response.terminalId;
                setConnected(true);
                setLoading(false);

              termInstance.writeln(`\x1b[1;32m✓ Connected (${response.mode})\x1b[0m`);
              if (response.dockerContainer) {
                termInstance.writeln(`\x1b[1;34m✓ Docker Container: ${response.dockerContainer}\x1b[0m`);
              }
              termInstance.write("\r\n");

              // Listen for terminal output
              socket.on("terminal:data", (data: any) => {
                if (data.terminalId === response.terminalId) {
                  termInstance.write(data.data);
                }
              });

              // Handle terminal exit
              socket.on("terminal:exit", (data: any) => {
                if (data.terminalId === response.terminalId) {
                  termInstance.writeln("\r\n\x1b[1;31m✗ Terminal exited\x1b[0m");
                  setConnected(false);
                }
              });

              // Handle terminal errors
              socket.on("terminal:error", (data: any) => {
                if (data.terminalId === response.terminalId) {
                  termInstance.writeln(`\r\n\x1b[1;31m✗ Error: ${data.error}\x1b[0m`);
                }
              });

              // Send input from xterm to socket
              termInstance.onData((data: string) => {
                socket.emit("terminal:input", {
                  terminalId: response.terminalId,
                  input: data,
                });
              });

              // Trigger initial resize
              socket.emit("terminal:resize", {
                terminalId: response.terminalId,
                cols: termInstance.cols,
                rows: termInstance.rows,
              });
            } else {
              termInstance.writeln(`\x1b[1;31m✗ Failed to create terminal: ${response.error}\x1b[0m`);
              setLoading(false);
            }
          });
        };

        if (socket.connected) {
          connectAndCreate();
        } else {
          socket.on("connect", connectAndCreate);
        }

        // Resize handler
        const handleResize = () => {
          if (fitAddonInstance && termInstance) {
            try {
              fitAddonInstance.fit();
              const activeId = terminalIdRef.current;
              if (activeId) {
                socket.emit("terminal:resize", {
                  terminalId: activeId,
                  cols: termInstance.cols,
                  rows: termInstance.rows,
                });
              }
            } catch (err) {
              // Ignore fit errors if element not fully in layout
            }
          }
        };

        window.addEventListener("resize", handleResize);

        // Keep a ref of resize handler for cleanup
        (termInstance as any)._resizeHandler = handleResize;

      } catch (error) {
        console.error("Error initializing terminal:", error);
      }
    };

    initTerminal();

    return () => {
      isComponentMounted = false;
      
      const activeId = terminalIdRef.current;
      // Cleanup handlers
      if (socketRef.current) {
        if (activeId) {
          socketRef.current.emit("terminal:close", { terminalId: activeId });
        }
        socketRef.current.off("terminal:data");
        socketRef.current.off("terminal:exit");
        socketRef.current.off("terminal:error");
      }

      if (termInstance) {
        if ((termInstance as any)._resizeHandler) {
          window.removeEventListener("resize", (termInstance as any)._resizeHandler);
        }
        termInstance.dispose();
      }
    };
  }, []);

  // Handle Clear
  const handleClear = () => {
    if (xtermRef.current) {
      xtermRef.current.clear();
      xtermRef.current.focus();
    }
  };

  // Handle Reset
  const handleReset = () => {
    location.reload();
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.status}>
          <div className={`${styles.statusIndicator} ${connected ? styles.connected : ""}`}></div>
          <span className={styles.statusText}>
            {loading ? "Initializing Terminal..." : connected ? "Terminal Connected" : "Terminal Disconnected"}
          </span>
        </div>
        <div className={styles.controls}>
          <button 
            className={styles.button} 
            onClick={handleClear}
            disabled={!connected || loading}
          >
            Clear
          </button>
          <button 
            className={styles.button}
            onClick={handleReset}
            disabled={loading}
          >
            Reset
          </button>
        </div>
      </div>

      <div className={styles.output} style={{ padding: "8px", overflow: "hidden" }}>
        <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      </div>

      <div className={styles.footer} style={{ justifyContent: "center", padding: "8px" }}>
        <span className={styles.hint} style={{ color: "#888", fontSize: "11px" }}>
          💡 Click inside terminal to focus. Fully interactive shell support is enabled.
        </span>
      </div>
    </div>
  );
};

export default Terminal;
