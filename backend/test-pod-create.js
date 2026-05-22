import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const testRepliId = `test-pod-${Date.now()}`;

console.log(`[Test] Connecting to ${BACKEND_URL}`);
console.log(`[Test] Using repliId: ${testRepliId}`);

const socket = io(BACKEND_URL);

socket.on("connect", () => {
  console.log(`[Test] Connected to backend with socket id: ${socket.id}`);
  
  // Send init event to trigger pod creation
  socket.emit("init", {
    repliId: testRepliId,
    userId: "test-user-123"
  }, (response) => {
    console.log(`[Test] Init response:`, JSON.stringify(response, null, 2));
    
    if (response.success) {
      console.log(`[Test] ✓ Pod creation initiated: ${response.podName}`);
      console.log(`[Test] Pod status: ${response.podStatus}`);
      console.log(`[Test] Details:`, JSON.stringify(response.podDetails, null, 2));
    } else {
      console.log(`[Test] ✗ Error: ${response.error}`);
    }
    
    // Keep connection open for a bit to see events
    setTimeout(() => {
      socket.disconnect();
      process.exit(0);
    }, 5000);
  });
});

socket.on("disconnect", () => {
  console.log("[Test] Disconnected from backend");
});

socket.on("error", (error) => {
  console.error("[Test] Socket error:", error);
  process.exit(1);
});

socket.on("pod-terminated", (data) => {
  console.log("[Test] Pod terminated:", data);
});

// Timeout after 30 seconds
setTimeout(() => {
  console.log("[Test] Timeout - exiting");
  socket.disconnect();
  process.exit(1);
}, 30000);
