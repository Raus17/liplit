import { io } from "socket.io-client";

const BACKEND_URL = "http://localhost:8020";

console.log("═══════════════════════════════════════════════════════════");
console.log("         SOCKET.IO DEBUG TEST CLIENT");
console.log("═══════════════════════════════════════════════════════════\n");

const socket = io(BACKEND_URL, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 5,
  transports: ["websocket", "polling"],
});

let testsPassed = 0;
let testsFailed = 0;

// Helper function for test results
const test = (name, condition, details = "") => {
  if (condition) {
    console.log(`✓ [PASS] ${name}`);
    if (details) console.log(`  → ${details}`);
    testsPassed++;
  } else {
    console.log(`✗ [FAIL] ${name}`);
    if (details) console.log(`  → ${details}`);
    testsFailed++;
  }
};

// Listen for all events to debug
socket.onAny((eventName, ...args) => {
  console.log(`\n🔔 EVENT RECEIVED: "${eventName}"`);
  console.log(`   Args:`, JSON.stringify(args, null, 2));
});

// ═════════════════════════════════════════════════════════════════
// Test 1: Initial Connection
// ═════════════════════════════════════════════════════════════════

socket.on("connect", () => {
  console.log("\n┌─────────────────────────────────────────────────────────┐");
  console.log("│ TEST 1: INITIAL CONNECTION                              │");
  console.log("└─────────────────────────────────────────────────────────┘\n");

  test("Socket connection established", socket.connected, `Socket ID: ${socket.id}`);
  test("Socket ID is valid", socket.id && socket.id.length > 0, `ID: ${socket.id}`);
  test("Socket is in connected state", socket.connected, "Transport established");

  // ═════════════════════════════════════════════════════════════════
  // Test 2: Listen for "connected" event
  // ═════════════════════════════════════════════════════════════════

  console.log("\n┌─────────────────────────────────────────────────────────┐");
  console.log("│ TEST 2: LISTENING FOR 'CONNECTED' EVENT                │");
  console.log("└─────────────────────────────────────────────────────────┘\n");

  let connectedEventReceived = false;

  socket.once("connected", (data) => {
    console.log("\n✓ 'connected' event received!");
    console.log(`   Data:`, JSON.stringify(data, null, 2));
    connectedEventReceived = true;
    test("Server emits 'connected' event", true, "Event received within 5 seconds");

    // ═════════════════════════════════════════════════════════════════
    // Test 3: Send Init Event
    // ═════════════════════════════════════════════════════════════════

    console.log("\n┌─────────────────────────────────────────────────────────┐");
    console.log("│ TEST 3: SEND 'INIT' EVENT                              │");
    console.log("└─────────────────────────────────────────────────────────┘\n");

    socket.emit("init", {
      repliId: "debug-test-project",
      userId: "debug-test-user",
    }, (response) => {
      console.log("\n✓ 'init' callback received!");
      console.log(`   Response:`, JSON.stringify(response, null, 2));

      test("Init event processed", response?.success !== false, "Server acknowledged init");
      test("Pod name received", !!response?.podName, `Pod: ${response?.podName}`);
      test("Pod status provided", !!response?.podStatus, `Status: ${response?.podStatus}`);

      // ═════════════════════════════════════════════════════════════════
      // Test 4: Test File Operations
      // ═════════════════════════════════════════════════════════════════

      console.log("\n┌─────────────────────────────────────────────────────────┐");
      console.log("│ TEST 4: FILE OPERATIONS                                 │");
      console.log("└─────────────────────────────────────────────────────────┘\n");

      // Test createFile
      socket.emit(
        "createFile",
        {
          repliId: "debug-test-project",
          filePath: "test.txt",
          content: "Hello, World! Test content.",
        },
        (createResponse) => {
          console.log("\n✓ 'createFile' response:");
          console.log(`   Response:`, JSON.stringify(createResponse, null, 2));
          test("File created", createResponse?.success, "createFile event worked");

          // Test fetchContent
          socket.emit(
            "fetchContent",
            {
              repliId: "debug-test-project",
              filePath: "test.txt",
            },
            (fetchResponse) => {
              console.log("\n✓ 'fetchContent' response:");
              console.log(`   Response:`, JSON.stringify(fetchResponse, null, 2));
              test("File fetched", fetchResponse?.success, "fetchContent event worked");
              test(
                "Content matches",
                fetchResponse?.content === "Hello, World! Test content.",
                "Content correctly retrieved"
              );

              // ═════════════════════════════════════════════════════════════════
              // Test 5: Test Port Exposure
              // ═════════════════════════════════════════════════════════════════

              console.log("\n┌─────────────────────────────────────────────────────────┐");
              console.log("│ TEST 5: PORT EXPOSURE                                   │");
              console.log("└─────────────────────────────────────────────────────────┘\n");

              socket.emit("expose-port", { port: 3000 }, (exposeResponse) => {
                console.log("\n✓ 'expose-port' response:");
                console.log(`   Response:`, JSON.stringify(exposeResponse, null, 2));
                test("Port exposure requested", !!exposeResponse, "expose-port event worked");

                // ═════════════════════════════════════════════════════════════════
                // Print Summary
                // ═════════════════════════════════════════════════════════════════

                console.log("\n╔═══════════════════════════════════════════════════════════╗");
                console.log("║                    TEST SUMMARY                           ║");
                console.log("╚═══════════════════════════════════════════════════════════╝\n");
                console.log(`   ✓ Tests Passed: ${testsPassed}`);
                console.log(`   ✗ Tests Failed: ${testsFailed}`);
                console.log(
                  `   📊 Success Rate: ${Math.round(
                    (testsPassed / (testsPassed + testsFailed)) * 100
                  )}%\n`
                );

                // Keep connection alive for 10 more seconds to observe server behavior
                console.log("Keeping connection alive for 10 seconds to observe server...\n");
                setTimeout(() => {
                  console.log("\n✓ Test completed. Disconnecting...");
                  socket.disconnect();
                  process.exit(testsFailed > 0 ? 1 : 0);
                }, 10000);
              });
            }
          );
        }
      );
    });
  });

  // Timeout for "connected" event
  setTimeout(() => {
    if (!connectedEventReceived) {
      test("Server emits 'connected' event", false, "No event received within 5 seconds");
      console.log("\n✗ [CRITICAL] Server is not emitting 'connected' event!");
      console.log("   This indicates socket handlers may not be properly initialized.\n");

      setTimeout(() => {
        socket.disconnect();
        process.exit(1);
      }, 2000);
    }
  }, 5000);
});

socket.on("connect_error", (error) => {
  console.error("\n✗ Connection error:", error.message);
  console.error("   Error code:", error.code);
  console.error("   Error:", error);
  process.exit(1);
});

socket.on("disconnect", () => {
  console.log("\n✓ Disconnected from backend");
});

// Timeout after 60 seconds
setTimeout(() => {
  console.error("\n✗ Test timeout (60 seconds)");
  process.exit(1);
}, 60000);
