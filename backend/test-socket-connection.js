import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const socket = io(BACKEND_URL, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5,
});

socket.on("connect", () => {
  console.log(`✓ Connected to backend: ${socket.id}`);

  // Send init event to trigger pod creation
  socket.emit("init", {
    repliId: "test-project-e2e",
    userId: "test-user-123",
  }, (response) => {
    console.log("\n📊 Init Response:");
    console.log(JSON.stringify(response, null, 2));

    // Keep connection alive for a few seconds to see pod status
    setTimeout(() => {
      console.log("\n✓ Test completed. Closing connection...");
      socket.disconnect();
      process.exit(0);
    }, 3000);
  });
});

socket.on("connect_error", (error) => {
  console.error("✗ Connection error:", error.message);
  process.exit(1);
});

socket.on("disconnect", () => {
  console.log("✓ Disconnected from backend");
});

// Timeout after 10 seconds
setTimeout(() => {
  console.error("✗ Test timeout");
  process.exit(1);
}, 10000);
