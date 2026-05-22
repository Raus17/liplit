import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const testRepliId = `test-running-${Date.now()}`;

console.log(`[Test] Connecting to ${BACKEND_URL}`);
console.log(`[Test] Using repliId: ${testRepliId}`);

const socket = io(BACKEND_URL);

socket.on("connect", () => {
  console.log(`[Test] Connected with socket id: ${socket.id}`);
  
  socket.emit("init", {
    repliId: testRepliId,
    userId: "test-user-123"
  }, (response) => {
    console.log(`[Test] \n=== INIT RESPONSE ===`);
    console.log(`[Test] Success: ${response.success}`);
    console.log(`[Test] Pod Name: ${response.podName}`);
    console.log(`[Test] Pod Status: ${response.podStatus}`);
    console.log(`[Test] Is Ready: ${response.podDetails?.isReady}`);
    console.log(`[Test] Message: ${response.message}\n`);
    
    if (response.success && response.podName) {
      console.log(`[Test] ⏳ Waiting 60 seconds for pod to transition to Running...`);
      console.log(`[Test] Keeping connection alive...\n`);
      
      let checkCount = 0;
      const checkInterval = setInterval(() => {
        checkCount++;
        console.log(`[Test] Check ${checkCount}/12 - Connection still alive...`);
        
        if (checkCount >= 12) {
          clearInterval(checkInterval);
          console.log(`\n[Test] ⚠️  Pod status after 60 seconds - disconnecting now`);
          socket.disconnect();
          process.exit(0);
        }
      }, 5000);
    }
  });
});

socket.on("disconnect", () => {
  console.log("[Test] Disconnected from backend");
});

socket.on("error", (error) => {
  console.error("[Test] Socket error:", error);
  process.exit(1);
});

// Timeout after 90 seconds
setTimeout(() => {
  console.log("[Test] Test timeout - exiting");
  socket.disconnect();
  process.exit(1);
}, 90000);
