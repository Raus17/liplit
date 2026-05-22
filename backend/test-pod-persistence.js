import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const socket = io(BACKEND_URL, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5,
});

socket.on("connect", () => {
  console.log(`✓ Connected to backend: ${socket.id}\n`);

  // Send init event to trigger pod creation
  socket.emit("init", {
    repliId: "test-project-persistent",
    userId: "test-user-persistent",
  }, (response) => {
    console.log("📊 Init Response:");
    console.log(JSON.stringify(response, null, 2));
    console.log(`\n🕐 Keeping connection alive for 45 seconds to check pod status...\n`);
  });
});

socket.on("connect_error", (error) => {
  console.error("✗ Connection error:", error.message);
  process.exit(1);
});

socket.on("pod-status-update", (data) => {
  console.log("📡 Pod Status Update:", data);
});

// Keep alive for 45 seconds
setTimeout(() => {
  console.log("\n✓ Test completed. Disconnecting...");
  socket.disconnect();
  process.exit(0);
}, 45000);

// Timeout safety
setTimeout(() => {
  console.error("✗ Test timeout");
  process.exit(1);
}, 50000);
