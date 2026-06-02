import dotenv from "dotenv";
import path from "path";
import { spawn } from "child_process";

dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), ".env.terminal") });

import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
import k8s from "@kubernetes/client-node";
import projectRoutes from "./routes/project.route.js";
import { setupSocketHandlers } from "./socket/socket.handler.js";
import {
  injectUserSessions,
  setupTerminalHandlers,
  closeTerminalsForPod,
} from "./terminal/terminal.handler.js";

// ─────────────────────────────────────────────
// App & HTTP server
// ─────────────────────────────────────────────
const app = express();
const httpServer = createServer(app);

// ─────────────────────────────────────────────
// Kubernetes setup
// ─────────────────────────────────────────────
const kubeConfig = new k8s.KubeConfig();
let k8sApi = null;
const namespace = process.env.K8S_NAMESPACE || "default";
const isRunningInK8s = process.env.KUBERNETES_SERVICE_HOST !== undefined;

try {
  if (isRunningInK8s) {
    kubeConfig.loadFromCluster();
  } else {
    kubeConfig.loadFromDefault(); // picks up ~/.kube/config → minikube context
  }
  k8sApi = kubeConfig.makeApiClient(k8s.CoreV1Api);
  console.log("[K8s] Connected to Kubernetes API");
} catch (error) {
  console.warn("[K8s] Could not connect to Kubernetes API:", error.message);
  console.warn("[K8s] Pod creation disabled - running in development mode");
}

// ─────────────────────────────────────────────
// Socket.io
// ─────────────────────────────────────────────
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
  },
  transports: ["websocket", "polling"],
});

// ─────────────────────────────────────────────
// Express middleware & routes
// ─────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.get("/health", (req, res) =>
  res.json({ status: "ok", timestamp: new Date().toISOString() })
);
app.use("/api", projectRoutes);

// ─────────────────────────────────────────────
// Session store
// repliId → { socketId, userId, podName, connectedAt }
//
// podName is derived deterministically from repliId so we never
// lose track of it even without a DB.
// ─────────────────────────────────────────────
const userSessions = new Map();
const IDLE_TIMEOUT = 5 * 60 * 1000; // 5 minutes

// Port-forward tracking
// repliId → { process, hostPort }
const activePortForwards = new Map();

// Give the terminal handler a reference to the live sessions map
// so it can look up podName when the client opens a terminal
injectUserSessions(userSessions);

// ─────────────────────────────────────────────
// Cleanup old pods on startup
// ─────────────────────────────────────────────
async function cleanupOldPods() {
  if (!k8sApi) {
    console.log("[Startup] Skipping pod cleanup - K8s API not available");
    return;
  }

  try {
    console.log("[Startup] 🧹 Cleaning up old pods from previous runs...");
    
    // List all pods with label app=replit-user-pod
    const pods = await k8sApi.listNamespacedPod(
      namespace,
      undefined,
      undefined,
      undefined,
      undefined,
      "app=replit-user-pod"
    );

    const podList = pods.body?.items || [];
    
    if (podList.length === 0) {
      console.log("[Startup] No old pods found - clean slate ✓");
      return;
    }

    console.log(`[Startup] Found ${podList.length} old pod(s) - deleting...`);

    for (const pod of podList) {
      const podName = pod.metadata?.name;
      try {
        await k8sApi.deleteNamespacedPod(podName, namespace);
        console.log(`[Startup] ✓ Deleted pod: ${podName}`);
      } catch (err) {
        if (err?.response?.statusCode !== 404) {
          console.warn(`[Startup] ⚠️ Failed to delete ${podName}: ${err.message}`);
        }
      }
    }

    console.log("[Startup] ✓ Old pod cleanup complete");
  } catch (error) {
    console.warn("[Startup] ⚠️ Error during pod cleanup:", error.message);
    // Don't fail startup if cleanup fails
  }
}

// Run cleanup when server starts
await cleanupOldPods();

// ─────────────────────────────────────────────
// Global error handlers (prevent server crashes)
// ─────────────────────────────────────────────
process.on('uncaughtException', (error) => {
  console.error('[ERROR] Uncaught Exception:', error.message);
  console.error('[ERROR] Stack:', error.stack);
  // DON'T exit - let the server keep running
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[ERROR] Unhandled Rejection:', reason);
  console.error('[ERROR] Promise:', promise);
  // DON'T exit - let the server keep running
});

// ─────────────────────────────────────────────
// Pod helpers
// ─────────────────────────────────────────────

/**
 * Deterministic pod name from repliId.
 * Keeps it lowercase and within K8s naming rules.
 */
function podNameFromRepliId(repliId) {
  return `user-pod-${repliId.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
}

/**
 * Expose a user's pod port using kubectl port-forward
 * Works great for local development (minikube)
 */
async function exposeUserPort(repliId, port = 3000) {
  const podName = podNameFromRepliId(repliId);
  
  // Check if port-forward already exists
  if (activePortForwards.has(repliId)) {
    console.log(`[Port-Forward] Port-forward already active for ${repliId}`);
    return `http://localhost:${activePortForwards.get(repliId).hostPort}`;
  }
  
  // Pick a free host port (40000–41000 range)
  const hostPort = 40000 + Math.floor(Math.random() * 1000);

  try {
    const pf = spawn("kubectl", [
      "port-forward",
      `pod/${podName}`,
      `${hostPort}:${port}`,
      "-n", namespace,
    ]);

    pf.stdout.on("data", (d) => {
      console.log(`[Port-Forward] ${d}`);
    });

    pf.stderr.on("data", (d) => {
      console.error(`[Port-Forward] ${d}`);
    });

    pf.on("error", (err) => {
      console.error(`[Port-Forward] Process error: ${err.message}`);
      activePortForwards.delete(repliId);
    });

    pf.on("exit", (code) => {
      console.log(`[Port-Forward] Process exited with code ${code}`);
      activePortForwards.delete(repliId);
    });

    activePortForwards.set(repliId, { process: pf, hostPort });

    // Give it a moment to bind
    await new Promise((res) => setTimeout(res, 1500));

    const url = `http://localhost:${hostPort}`;
    console.log(`[Port-Forward] ✓ Exposed ${podName}:${port} → ${url}`);
    return url;
  } catch (error) {
    console.error("[Port-Forward] ✗ Error starting port-forward:", error.message);
    return null;
  }
}

/**
 * Stop port-forward for a specific repliId
 */
function stopPortForward(repliId) {
  const pf = activePortForwards.get(repliId);
  if (pf) {
    console.log(`[Port-Forward] Stopping port-forward for ${repliId}`);
    pf.process.kill();
    activePortForwards.delete(repliId);
  }
}


async function createUserPod(repliId, userId) {
  if (!k8sApi) {
    console.error("[K8s] ✗ K8s API NOT available - pod creation failed");
    return null;
  }

  const podName = podNameFromRepliId(repliId);

  // Check if pod already exists - if so, delete and recreate
  try {
    const existing = await k8sApi.readNamespacedPod(podName, namespace);
    console.log(`[K8s] ℹ️  Pod ${podName} already exists (phase: ${existing.body?.status?.phase}), deleting old pod...`);
    
    try {
      await k8sApi.deleteNamespacedPod(podName, namespace);
      console.log(`[K8s] ✓ Old pod ${podName} deleted successfully`);
      // Wait a brief moment for deletion to propagate
      await new Promise(resolve => setTimeout(resolve, 1000));
    } catch (deleteErr) {
      console.warn(`[K8s] ⚠️  Error deleting old pod: ${deleteErr.message}`);
    }
  } catch (err) {
    if (err?.response?.statusCode !== 404) {
      console.error(`[K8s] Error reading existing pod: ${err.message}`);
    }
    // 404 → doesn't exist yet, proceed to create
  }

  const pod = {
    apiVersion: "v1",
    kind: "Pod",
    metadata: {
      name: podName,
      namespace,
      labels: {
        app: "replit-user-pod",
        "repli-id": repliId,
        userId,
      },
    },
    spec: {
      containers: [
        {
          name: "workspace",
          image: process.env.WORKSPACE_IMAGE || "replit-backend:latest",
          imagePullPolicy: "Never",
          resources: {
            requests: { memory: "256Mi", cpu: "100m" },
            limits: { memory: "512Mi", cpu: "500m" },
          },
          env: [
            { name: "REPLI_ID", value: repliId },
            { name: "USER_ID", value: userId },
            { name: "FRONTEND_URL", value: process.env.FRONTEND_URL || "http://localhost:3000" },
            { name: "S3_BUCKET", value: process.env.S3_BUCKET || "" },
            { name: "AWS_REGION", value: process.env.AWS_REGION || "" },
            { name: "AWS_ACCESS_KEY_ID", value: process.env.AWS_ACCESS_KEY_ID || "" },
            { name: "AWS_SECRET_ACCESS_KEY", value: process.env.AWS_SECRET_ACCESS_KEY || "" },
          ],
        },
      ],
      restartPolicy: "Never",
      automountServiceAccountToken: false,
      terminationGracePeriodSeconds: 10,
    },
  };

  try {
    console.log(`[K8s] Creating pod ${podName}...`);
    await k8sApi.createNamespacedPod(namespace, pod);
    console.log(`[K8s] ✓ Pod ${podName} created successfully`);
    console.log(`[K8s] ℹ️  Waiting for pod to be ready (this may take 30-60 seconds)...`);
    return podName;
  } catch (error) {
    console.error("[K8s] ✗ Error creating pod:", error.message);
    if (error?.response?.body?.message) {
      console.error("[K8s] Details:", error.response.body.message);
    }
    return null;
  }
}

async function deleteUserPod(repliId) {
  if (!k8sApi) return;

  const podName = podNameFromRepliId(repliId);

  // Kill any open terminals for this pod first
  closeTerminalsForPod(podName);

  try {
    await k8sApi.deleteNamespacedPod(podName, namespace);
    console.log(`[K8s] Pod deleted: ${podName}`);
  } catch (error) {
    // 404 is fine — pod already gone
    if (error?.response?.statusCode !== 404) {
      console.error("[K8s] Error deleting pod:", error.message);
    }
  }
}

// ─────────────────────────────────────────────
// SINGLE Socket.io connection handler
// All socket events live here — no duplicate io.on('connection')
// in other files.
// ─────────────────────────────────────────────
io.on("connection", (socket) => {
  console.log("[Socket.io] Client connected:", socket.id);

  let repliId = null;
  let idleTimer = null;

  const clearIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
  };

  const resetIdle = () => {
    clearIdle();
    if (!repliId) return;
    idleTimer = setTimeout(async () => {
      console.log(`[Socket.io] Idle timeout for repliId: ${repliId}`);
      try {
        stopPortForward(repliId);  // ✅ cleanup port-forward
        await deleteUserPod(repliId);
        userSessions.delete(repliId);
        socket.emit("pod-terminated", { reason: "idle-timeout" });
      } catch (err) {
        console.error(`[Socket.io] Error during idle timeout cleanup: ${err.message}`);
      }
    }, IDLE_TIMEOUT);
  };

  // Setup error handler for this socket to prevent crashes
  socket.on("error", (err) => {
    console.error("[Socket.io] Socket error:", err.message);
  });

  // ── init ──────────────────────────────────
  // Client sends this right after connecting, with the project they're opening
  socket.on("init", async (data, callback) => {
    try {
      repliId = data.repliId;
      const userId = data.userId || socket.id;

      console.log(`[Socket.io] init → repliId: ${repliId}, userId: ${userId}`);

      let podName = null;

      if (!userSessions.has(repliId)) {
        // Create the pod and store its name in the session
        try {
          podName = await createUserPod(repliId, userId);
        } catch (podErr) {
          console.error(`[Socket.io] Error creating pod: ${podErr.message}`);
          return callback?.({
            success: false,
            error: `Failed to create pod: ${podErr.message}`,
          });
        }

        userSessions.set(repliId, {
          socketId: socket.id,
          userId,
          podName,
          workingDir: `/app/tmp/${repliId}`,  // Restricted to repliId's subdirectory
          connectedAt: new Date(),
        });

        console.log(`[Socket.io] ✓ Session created for ${repliId} → pod: ${podName}`);
      } else {
        // Session already exists (e.g. reconnect)
        podName = userSessions.get(repliId).podName;
        userSessions.get(repliId).socketId = socket.id;
        console.log(`[Socket.io] ✓ Session resumed for ${repliId} → pod: ${podName}`);
      }

      resetIdle();
      socket.onAny(resetIdle);

      // Get current pod status to send to client
      let podStatus = "unknown";
      let podDetails = {};
      
      if (podName && k8sApi) {
        try {
          const res = await k8sApi.readNamespacedPod(podName, namespace);
          podStatus = res.body?.status?.phase || "unknown";
          const conditions = res.body?.status?.conditions || [];
          const ready = conditions.find((c) => c.type === "Ready");
          podDetails = {
            phase: podStatus,
            isReady: ready?.status === "True",
            containerStatuses: res.body?.status?.containerStatuses?.map(cs => ({
              name: cs.name,
              ready: cs.ready,
              state: cs.state?.running ? "Running" : cs.state?.waiting?.reason || "Unknown"
            }))
          };
          console.log(`[Socket.io] 📊 Pod status: ${JSON.stringify(podDetails)}`);
        } catch (err) {
          console.warn(`[Socket.io] Could not fetch pod status: ${err.message}`);
        }
      }

      callback?.({
        success: true,
        repliId,
        podName,
        podStatus,
        podDetails,
        message: podName
          ? `✓ Pod ${podName} is starting (phase: ${podStatus})`
          : "✓ Running without K8s (dev mode)",
      });
    } catch (error) {
      console.error("[Socket.io] Unexpected error in init:", error.message);
      callback?.({
        success: false,
        error: `Unexpected error: ${error.message}`,
      });
    }
  });

  // ── terminal events ───────────────────────
  // Wire all terminal:* events for this socket.
  // We pass k8sApi so the terminal handler can do pod readiness checks.
  try {
    setupTerminalHandlers(socket, k8sApi);
  } catch (err) {
    console.error("[Socket.io] Error setting up terminal handlers:", err.message);
  }

  // ── your existing socket handlers ─────────
  try {
    setupSocketHandlers(socket);
  } catch (err) {
    console.error("[Socket.io] Error setting up socket handlers:", err.message);
  }

  // ── expose port (Service + Ingress) ───────
  socket.on("expose-port", async ({ repliId: passedRepliId, port = 3000 }, callback) => {
    try {
      // Use passed repliId or fall back to socket state
      const effectiveRepliId = passedRepliId || repliId;
      
      console.log(`[Socket.io] expose-port event → repliId: ${effectiveRepliId}, port: ${port}`);
      console.log(`[Socket.io] Socket state repliId: ${repliId}, Passed repliId: ${passedRepliId}`);
      
      if (!effectiveRepliId) {
        console.error(`[Socket.io] expose-port: No repliId found. Socket repliId=${repliId}, passed=${passedRepliId}`);
        callback?.({ success: false, error: "No repliId found. Please refresh and try again." });
        return;
      }

      try {
        const publicUrl = await exposeUserPort(effectiveRepliId, port);
        
        if (publicUrl) {
          callback?.({ 
            success: true, 
            url: publicUrl,
            message: `✓ Your app is now exposed at ${publicUrl}`,
          });
          
          // Notify client that port is exposed
          socket.emit("port-exposed", {
            port,
            url: publicUrl,
            message: `App running on port ${port} is now publicly accessible`,
          });
        } else {
          callback?.({ 
            success: false, 
            error: "Failed to create service" 
          });
        }
      } catch (error) {
        console.error("[Socket.io] expose-port error:", error.message);
        callback?.({ 
          success: false, 
          error: error.message 
        });
      }
    } catch (err) {
      console.error("[Socket.io] Unexpected error in expose-port:", err.message);
      callback?.({ 
        success: false, 
        error: `Unexpected error: ${err.message}` 
      });
    }
  });

  // ── disconnect ────────────────────────────
  socket.on("disconnect", async () => {
    console.log("[Socket.io] Client disconnected:", socket.id);
    clearIdle();

    if (repliId) {
      try {
        stopPortForward(repliId);  // ✅ cleanup port-forward
        await deleteUserPod(repliId);
        userSessions.delete(repliId);
        console.log(`[Socket.io] Session cleaned up for repliId: ${repliId}`);
      } catch (err) {
        console.error(`[Socket.io] Error during disconnect cleanup: ${err.message}`);
      }
    }
  });
});

// NOTE: setupSocketHandlers currently calls io.on('connection') internally.
// That creates a SECOND connection handler which conflicts with the one above.
// You should refactor it to accept a socket instead of io, then call it inside
// the connection handler above. Until then, leave this line out or it will
// double-fire events.
//
// setupSocketHandlers(io);  ← DO NOT call this until refactored

// ─────────────────────────────────────────────
// Start server
// ─────────────────────────────────────────────
const PORT = process.env.PORT || 8020;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

httpServer.listen(PORT, () => {
  console.log("\n╔════════════════════════════════════════════════════════╗");
  console.log("║ ✓ SERVER RUNNING                                      ║");
  console.log(`║ Port: ${String(PORT).padEnd(48)}║`);
  console.log(`║ Frontend: ${FRONTEND_URL.padEnd(44)}║`);
  console.log(`║ Kubernetes: ${(isRunningInK8s ? "IN-CLUSTER" : "LOCAL (minikube)").padEnd(42)}║`);
  console.log(`║ Namespace: ${namespace.padEnd(43)}║`);
  console.log("╚════════════════════════════════════════════════════════╝\n");
});

// ─────────────────────────────────────────────
// Graceful shutdown
// ─────────────────────────────────────────────
async function shutdown(signal) {
  console.log(`[Server] ${signal} received, shutting down...`);

  for (const [repliId] of userSessions.entries()) {
    await deleteUserPod(repliId);
  }

  httpServer.close(() => {
    console.log("[Server] HTTP server closed");
    process.exit(0);
  });

  setTimeout(() => {
    console.error("[Server] Forced exit after 30s");
    process.exit(1);
  }, 30000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

