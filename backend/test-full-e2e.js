import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";
const socket = io(BACKEND_URL, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5,
});

let currentRepliId = "test-full-e2e";

socket.on("connect", () => {
  console.log(`✓ Connected: ${socket.id}\n`);

  // Step 1: Initialize pod creation
  socket.emit("init", {
    repliId: currentRepliId,
    userId: "test-user",
  }, (response) => {
    console.log("STEP 1 ✓ Pod Creation:");
    console.log(`  Pod Name: ${response.podName}`);
    console.log(`  Status: ${response.podStatus}`);
    console.log(`  Ready: ${response.podDetails?.isReady}\n`);
    
    // Step 2: After 15 seconds, try terminal creation
    setTimeout(() => {
      console.log("STEP 2 → Creating terminal...\n");
      socket.emit("terminal:create", {
        repliId: currentRepliId,
        cols: 120,
        rows: 30
      }, (terminalResponse) => {
        if (!terminalResponse.success) {
          console.log("❌ Terminal creation FAILED:");
          console.log(`  Error: ${terminalResponse.error}`);
          console.log(`  Hint: ${terminalResponse.hint}`);
          return;
        }
        
        console.log("✓ Terminal created successfully!");
        console.log(`  Terminal ID: ${terminalResponse.terminalId}`);
        console.log(`  Pod: ${terminalResponse.podName}\n`);
        
        // Step 3: Send command
        setTimeout(() => {
          console.log("STEP 3 → Sending command: 'echo Hello from pod'\n");
          socket.emit("terminal:write", {
            terminalId: terminalResponse.terminalId,
            input: "echo Hello from pod\n"
          });

          // Listen for terminal output
          socket.on("terminal:data", (data) => {
            console.log("📥 Terminal Output:");
            console.log(data.data.toString());
          });
        }, 500);
      });
    }, 15000);
  });
});

socket.on("connect_error", (error) => {
  console.error("✗ Connection error:", error.message);
  process.exit(1);
});

// Test duration
setTimeout(() => {
  console.log("\n✓ Test completed.");
  socket.disconnect();
  process.exit(0);
}, 60000);

// Timeout safety
setTimeout(() => {
  console.error("✗ Test timeout");
  process.exit(1);
}, 65000);
