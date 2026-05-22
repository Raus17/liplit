import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const testRepliId = `persistent-pod-${Date.now()}`;

console.log(`[PersistentTest] Creating persistent pod: ${testRepliId}`);

const socket = io(BACKEND_URL);

socket.on("connect", () => {
  console.log(`[PersistentTest] Connected`);
  
  socket.emit("init", {
    repliId: testRepliId,
    userId: "test-user"
  }, (response) => {
    if (response.success) {
      console.log(`[PersistentTest] ✓ Pod created: ${response.podName}`);
      console.log(`[PersistentTest] Keeping connection open for 120 seconds...`);
      console.log(`[PersistentTest] You can restart the server now during this window`);
    }
  });
});

// Keep alive for 2 minutes
setTimeout(() => {
  console.log(`[PersistentTest] Done - disconnecting`);
  socket.disconnect();
  process.exit(0);
}, 120000);
