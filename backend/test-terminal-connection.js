import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const socket = io(BACKEND_URL, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5,
});

let terminalId = null;

socket.on("connect", () => {
  console.log(`✓ Connected to backend: ${socket.id}\n`);

  // Send init event to trigger pod creation
  socket.emit("init", {
    repliId: "test-project-terminal",
    userId: "test-user-terminal",
  }, (response) => {
    console.log("📊 Init Response:");
    console.log(`  Pod Name: ${response.podName}`);
    console.log(`  Pod Status: ${response.podStatus}`);
    console.log(`  Is Ready: ${response.podDetails?.isReady}\n`);
    
    // Wait 3 seconds for pod to be fully ready, then open terminal
    setTimeout(() => {
      console.log("🔌 Opening terminal...");
      socket.emit("terminal:open", { podName: response.podName }, (data) => {
        console.log("✓ Terminal opened:");
        console.log(JSON.stringify(data, null, 2));
        terminalId = data.terminalId;

        // Send command
        setTimeout(() => {
          console.log("\n📤 Sending command: 'ls -la'");
          socket.emit("terminal:write", {
            terminalId: terminalId,
            input: "ls -la\n"
          });

          // Listen for output
          socket.on("terminal:output", (data) => {
            console.log(`\n📥 Terminal Output:\n${data.output}`);
          });
        }, 1000);
      });
    }, 3000);
  });
});

socket.on("connect_error", (error) => {
  console.error("✗ Connection error:", error.message);
  process.exit(1);
});

socket.on("disconnect", () => {
  console.log("\n✓ Disconnected");
});

// Keep alive for 30 seconds
setTimeout(() => {
  console.log("\n✓ Test completed. Disconnecting...");
  socket.disconnect();
  process.exit(0);
}, 30000);

// Timeout safety
setTimeout(() => {
  console.error("✗ Test timeout");
  process.exit(1);
}, 35000);
