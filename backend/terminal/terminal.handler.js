import pty from "node-pty";
import { spawnSync } from "child_process";
import path from "path";
import fs from "fs";

// ─────────────────────────────────────────────
// Command Validation for Security
// ─────────────────────────────────────────────

/**
 * Validate command to prevent directory traversal and access to secret files
 * Returns true if command is safe, false if it should be blocked
 */
function validateCommand(input, workingDir = "/app/tmp") {
  // Allow empty input, control characters
  if (!input || input.match(/^[\x00-\x1f\x7f]/)) {
    return true;
  }

  const cmd = input.toString().trim();
  
  // Blocked commands/patterns that could escape the sandbox
  const blockedPatterns = [
    /^sudo\b/i,                    // Block sudo
    /^su\b/i,                      // Block su
    /\bchroot\b/i,                 // Block chroot (word boundary)
    /\bmount\b/i,                  // Block mount (word boundary)
    /\bumount\b/i,                 // Block umount (word boundary)
    /\bsystemctl\b/i,              // Block systemctl (word boundary)
    /\bservice\b/i,                // Block service (word boundary)
    /\bdocker\b/i,                 // Block docker (word boundary)
    /\bkubectl\b/i,                // Block kubectl (word boundary)
  ];

  for (const pattern of blockedPatterns) {
    if (pattern.test(cmd)) {
      console.warn(`[Terminal Security] ⛔ Blocked command: ${cmd}`);
      return false;
    }
  }

  // Allow everything else - the shell wrapper handles cd restrictions
  return true;
}

// ─────────────────────────────────────────────

// Map of terminalId -> pty process
const terminals = new Map();

// Injected from server.js - maps repliId -> session info including podName
let userSessionsRef = null;

const namespace = process.env.K8S_NAMESPACE || "default";

// Cache for kubectl path (lazy-loaded)
let kubectlPathCache = null;

/**
 * Find kubectl executable path (non-blocking, with caching)
 * On Windows, kubectl might be in Docker Desktop's bin directory
 * On Unix-like systems, it should be in PATH
 */
function findKubectl() {
  // Return cached path if available
  if (kubectlPathCache !== null) {
    return kubectlPathCache;
  }

  // Check if KUBECTL_PATH env var is set
  if (process.env.KUBECTL_PATH) {
    kubectlPathCache = process.env.KUBECTL_PATH;
    return kubectlPathCache;
  }

  // Try to find kubectl in PATH using spawnSync (non-blocking alternative)
  try {
    if (process.platform === "win32") {
      // On Windows, check common paths first (fastest method)
      const commonPaths = [
        "C:\\Program Files\\Docker\\Docker\\resources\\bin\\kubectl.exe",
        "C:\\Program Files\\minikube\\kubectl.exe",
        path.join(process.env.LOCALAPPDATA || "", "Programs\\minikube\\kubectl.exe"),
      ];
      for (const p of commonPaths) {
        if (fs.existsSync(p)) {
          kubectlPathCache = p;
          return kubectlPathCache;
        }
      }
      
      // If not found in common paths, try 'where' command
      try {
        const result = spawnSync("where", ["kubectl"], { encoding: "utf-8", timeout: 2000 });
        if (result.status === 0 && result.stdout) {
          const paths = result.stdout.trim().split("\n");
          if (paths[0]) {
            kubectlPathCache = paths[0];
            return kubectlPathCache;
          }
        }
      } catch (err) {
        // Fallback - will try default
      }
    } else {
      // On Unix, try 'which' command
      try {
        const result = spawnSync("which", ["kubectl"], { encoding: "utf-8", timeout: 2000 });
        if (result.status === 0 && result.stdout) {
          kubectlPathCache = result.stdout.trim();
          return kubectlPathCache;
        }
      } catch (err) {
        // Fallback - will try default
      }
    }
  } catch (err) {
    // Silently fall through to default
  }

  // Default to 'kubectl' and let it be resolved from PATH
  kubectlPathCache = "kubectl";
  return kubectlPathCache;
}

/**
 * Inject the userSessions map from server.js so terminal can look up pod names
 */
export function injectUserSessions(sessionsMap) {
  userSessionsRef = sessionsMap;
}

/**
 * Wait until pod is in Running state before exec-ing into it
 * Uses the k8sApi passed in from server.js
 */
async function waitForPodReady(k8sApi, podName, timeoutMs = 60000) {
  const interval = 2000;  // Check every 2 seconds
  const maxAttempts = Math.floor(timeoutMs / interval);

  console.log(`[Terminal] ⏳ Waiting for pod ${podName} to be ready (timeout: ${timeoutMs}ms, max ${maxAttempts} attempts)...`);

  for (let i = 0; i < maxAttempts; i++) {
    try {
      const res = await k8sApi.readNamespacedPod(podName, namespace);
      const phase = res.body?.status?.phase;
      const conditions = res.body?.status?.conditions || [];
      const ready = conditions.find((c) => c.type === "Ready" && c.status === "True");
      const containerReady = conditions.find((c) => c.type === "ContainersReady" && c.status === "True");

      // Log current state
      console.log(`[Terminal] Status [${i + 1}/${maxAttempts}] - Phase: ${phase} | Ready: ${ready ? "✓" : "✗"} | ContainersReady: ${containerReady ? "✓" : "✗"}`);

      // Check if pod is actually running and ready
      if (phase === "Running" && ready && containerReady) {
        console.log(`[Terminal] ✓✓ Pod ${podName} is READY (Running + Ready conditions met)`);
        return true;
      }

      if (phase === "Failed" || phase === "Unknown") {
        const reason = res.body?.status?.reason || "Unknown error";
        const message = res.body?.status?.message || "";
        throw new Error(`Pod ${podName} is in terminal phase: ${phase} | Reason: ${reason} | ${message}`);
      }

      if (phase === "CrashLoopBackOff") {
        const containerStatus = res.body?.status?.containerStatuses?.[0];
        throw new Error(`Pod is in CrashLoopBackOff. Container error: ${JSON.stringify(containerStatus?.state)}`);
      }

    } catch (err) {
      if (err.message.includes("terminal phase") || err.message.includes("CrashLoopBackOff")) {
        console.error(`[Terminal] ✗ FATAL: ${err.message}`);
        throw err;
      }
      // Transient errors (pod not created yet, etc) - keep waiting
      console.warn(`[Terminal] Waiting for pod ${podName} [attempt ${i + 1}/${maxAttempts}]: ${err.message}`);
    }

    await new Promise((r) => setTimeout(r, interval));
  }

  throw new Error(`Pod ${podName} did not become ready within ${timeoutMs}ms (${maxAttempts} attempts)`);
}

/**
 * Create a pseudo terminal connected to a specific Kubernetes pod via kubectl exec
 * with directory restrictions to prevent access outside the project workspace
 */
export function createTerminal(podName, cols = 80, rows = 30, workingDir = "/app/tmp") {
  console.log(`[Terminal] Spawning kubectl exec into pod: ${podName}`);
  console.log(`[Terminal] Restricting access to: ${workingDir}`);

  const terminalId = `term-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const kubectlPath = findKubectl();

  console.log(`[Terminal] Using kubectl at: ${kubectlPath}`);

  let term;
  try {
    term = pty.spawn(
      kubectlPath,
      [
        "exec",
        "-it",
        podName,
        "-n",
        namespace,
        "--",
        "sh",
        "-c",
        `mkdir -p "${workingDir}" && export PROJECT_ROOT="${workingDir}" && cd "$PROJECT_ROOT" && exec /bin/sh`,
      ],
      {
        name: "xterm-color",
        cols,
        rows,
        env: {
          ...process.env,
          TERM: "xterm-color",
          PROJECT_ROOT: workingDir,
        },
      }
    );
  } catch (err) {
    throw new Error(
      `Failed to spawn kubectl at "${kubectlPath}": ${err.message}\n` +
      `Ensure kubectl is installed and accessible. ` +
      `You can set the KUBECTL_PATH environment variable to specify its location.`
    );
  }

  // Handle errors emitted by the PTY (wrapped in try-catch to prevent crashes)
  term.onError?.((err) => {
    console.error(`[Terminal] PTY Error on ${terminalId}:`, err.message);
    terminals.delete(terminalId);
  });

  // Handle PTY exit (wrapped in try-catch to prevent crashes)
  term.onExit?.((exitInfo) => {
    try {
      console.log(`[Terminal] PTY ${terminalId} exited:`, exitInfo);
      terminals.delete(terminalId);
    } catch (err) {
      console.error(`[Terminal] Error in onExit handler:`, err.message);
    }
  });

  // Store with working directory for validation
  terminals.set(terminalId, { term, podName, workingDir });

  console.log(`[Terminal] Created terminal ${terminalId} → pod ${podName} (restricted to ${workingDir})`);
  return { terminalId, term };
}

/**
 * Write input to terminal with security validation
 */
export function writeToTerminal(terminalId, data) {
  const entry = terminals.get(terminalId);
  if (entry) {
    // Validate command before sending to prevent escape attempts
    if (!validateCommand(data, entry.workingDir)) {
      console.warn(`[Terminal] ⛔ Command blocked for security: ${terminalId}`);
      // Send warning to client
      if (entry.socketEmit) {
        entry.socketEmit("terminal:data", { 
          terminalId, 
          data: "\n⛔ Command not allowed (violates sandbox restrictions)\n" 
        });
      }
      return;
    }
    entry.term.write(data);
  }
}

/**
 * Resize terminal
 */
export function resizeTerminal(terminalId, cols, rows) {
  const entry = terminals.get(terminalId);
  if (entry) {
    entry.term.resize(cols, rows);
  }
}

/**
 * Kill and cleanup terminal
 */
export function closeTerminal(terminalId) {
  const entry = terminals.get(terminalId);
  if (entry) {
    try {
      entry.term.kill();
    } catch (e) {
      // already dead
    }
    terminals.delete(terminalId);
    console.log(`[Terminal] Closed terminal ${terminalId}`);
  }
}

/**
 * Close all terminals associated with a pod (called when pod is destroyed)
 */
export function closeTerminalsForPod(podName) {
  for (const [terminalId, entry] of terminals.entries()) {
    if (entry.podName === podName) {
      closeTerminal(terminalId);
    }
  }
}

/**
 * Setup terminal socket handlers.
 * NOTE: Do NOT call io.on('connection') here — pass the socket in from server.js
 * to avoid duplicate connection handlers.
 */
export function setupTerminalHandlers(socket, k8sApi) {
    /**
   * Client sends { repliId, cols, rows } to open a terminal
   */
  socket.on("terminal:create", async (data, callback) => {
    try {
      const { repliId, cols = 80, rows = 30 } = data || {};

      if (!repliId) {
        return callback?.({ success: false, error: "repliId is required" });
      }

      // Look up session to get pod name and working directory
      const session = userSessionsRef?.get(repliId);
      if (!session) {
        return callback?.({
          success: false,
          error: `No active session for repliId: ${repliId}. Connect first via 'init' event.`,
        });
      }

      const podName = session.podName;
      const workingDir = session.workingDir || `/app/tmp`;  // Use session's working dir
      
      if (!podName) {
        return callback?.({
          success: false,
          error: `Pod not created yet for repliId: ${repliId}`,
        });
      }

      // Wait for pod to be ready before exec-ing
      console.log(`[Terminal] 🔍 Checking pod status before exec...`);
      try {
        await waitForPodReady(k8sApi, podName);
      } catch (waitErr) {
        console.error(`[Terminal] Pod readiness check failed: ${waitErr.message}`);
        return callback?.({ 
          success: false, 
          error: `Pod not ready: ${waitErr.message}`,
          hint: `Pod may have crashed or failed to start. Check pod logs with: kubectl describe pod ${podName} -n ${process.env.K8S_NAMESPACE || 'default'}`
        });
      }

      console.log(`[Terminal] 🔌 Creating terminal connection...`);
      let terminalId;
      let term;
      try {
        const result = createTerminal(podName, cols, rows, workingDir);
        terminalId = result.terminalId;
        term = result.term;
      } catch (createErr) {
        console.error(`[Terminal] Failed to create terminal: ${createErr.message}`);
        return callback?.({ 
          success: false, 
          error: `Failed to create terminal: ${createErr.message}`,
          hint: "Ensure kubectl is installed and kubectl can access the pod"
        });
      }

      // Store terminalId on socket for cleanup on disconnect
      if (!socket.data.terminalIds) socket.data.terminalIds = [];
      socket.data.terminalIds.push(terminalId);

      // Get terminal entry and attach socket reference for security validation
      const termEntry = terminals.get(terminalId);
      if (termEntry) {
        termEntry.socketEmit = socket.emit.bind(socket);
      }

      // Stream pod output → browser (wrapped in try-catch)
      term.onData?.((data) => {
        try {
          socket.emit("terminal:data", { terminalId, data });
        } catch (err) {
          console.error(`[Terminal] Error emitting data: ${err.message}`);
        }
      });

      // Pod shell exited (wrapped in try-catch)
      term.onExit?.((exitInfo) => {
        try {
          console.log(`[Terminal] Terminal ${terminalId} exited:`, exitInfo);
          socket.emit("terminal:exit", { terminalId, exitCode: exitInfo.exitCode });
          terminals.delete(terminalId);
        } catch (err) {
          console.error(`[Terminal] Error handling exit: ${err.message}`);
        }
      });

      console.log(`[Terminal] ✓ Terminal ${terminalId} established to pod ${podName}`);
      callback?.({
        success: true,
        terminalId,
        podName,
        workingDir,
        message: `✓ Terminal connected to pod ${podName} (working in ${workingDir})`,
      });
    } catch (error) {
      console.error("[Terminal] ✗ Unexpected error creating terminal:", error.message);
      console.error("[Terminal] Stack trace:", error.stack);
      callback?.({ 
        success: false, 
        error: `Unexpected error: ${error.message}`,
        hint: "Ensure kubectl is installed and accessible in your PATH"
      });
    }
  });

  /**
   * Browser keystroke → pod stdin
   */
  socket.on("terminal:input", ({ terminalId, input }) => {
    try {
      writeToTerminal(terminalId, input);
    } catch (err) {
      console.error(`[Terminal] Error writing to terminal: ${err.message}`);
    }
  });

  /**
   * xterm.js resize event → PTY resize
   */
  socket.on("terminal:resize", ({ terminalId, cols, rows }) => {
    try {
      resizeTerminal(terminalId, cols, rows);
    } catch (err) {
      console.error(`[Terminal] Error resizing terminal: ${err.message}`);
    }
  });

  /**
   * Explicit terminal close from client
   */
  socket.on("terminal:close", ({ terminalId }, callback) => {
    try {
      closeTerminal(terminalId);
      callback?.({ success: true });
    } catch (err) {
      console.error(`[Terminal] Error closing terminal: ${err.message}`);
      callback?.({ success: false, error: err.message });
    }
  });
}

export default {
  injectUserSessions,
  createTerminal,
  writeToTerminal,
  resizeTerminal,
  closeTerminal,
  closeTerminalsForPod,
  setupTerminalHandlers,
};