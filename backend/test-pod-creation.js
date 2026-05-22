import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const repliId = "test-demo";
const userId = "test-user-123";

console.log(`[Client] Connecting to ${BACKEND_URL}...`);

const socket = io(BACKEND_URL, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5,
});

socket.on("connect", () => {
  console.log(`[Client] ✓ Connected! Socket ID: ${socket.id}`);
  
  console.log(`[Client] Sending init event with repliId: ${repliId}`);
  socket.emit("init", { repliId, userId }, (response) => {
    console.log("\n[Client] ✓ Init callback response:", JSON.stringify(response, null, 2));
    
    if (response.success && response.podName) {
      console.log(`\n[Client] 📦 Pod created: ${response.podName}`);
      console.log(`[Client] 📊 Pod status: ${response.podStatus}`);
      console.log(`[Client] 📋 Pod details:`, JSON.stringify(response.podDetails, null, 2));
      
      // Try to open a terminal after pod is ready
      if (response.podDetails?.isReady) {
        console.log(`\n[Client] 🎯 Pod is ready! Opening terminal...`);
        socket.emit("terminal:open", { cols: 80, rows: 30 }, (termResponse) => {
          console.log("[Client] Terminal response:", termResponse);
          if (termResponse?.success) {
            console.log(`[Client] ✓ Terminal opened: ${termResponse.terminalId}`);
            setTimeout(() => {
              socket.disconnect();
              process.exit(0);
            }, 2000);
          } else {
            console.log("[Client] ✗ Terminal failed:", termResponse?.error);
            socket.disconnect();
            process.exit(1);
          }
        });
      } else {
        console.log(`\n[Client] ⏳ Pod is not ready yet (phase: ${response.podStatus})`);
        console.log("[Client] Waiting for pod to be ready...");
        
        // Wait and check pod status again
        setTimeout(() => {
          socket.emit("pod:status", {}, (statusResponse) => {
            console.log("[Client] Pod status update:", statusResponse);
            socket.disconnect();
            process.exit(0);
          });
        }, 5000);
      }
    } else {
      console.log("[Client] ✗ Init failed:", response.message);
      socket.disconnect();
      process.exit(1);
    }
  });
});

socket.on("disconnect", () => {
  console.log("[Client] ✗ Disconnected from server");
});

socket.on("error", (error) => {
  console.error("[Client] ✗ Socket error:", error);
  process.exit(1);
});
