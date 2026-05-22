/**
 * Complete End-to-End Health Check for Backend
 * Tests: REST endpoint + Socket connection + File ops + K8s pod creation
 */

import { io } from "socket.io-client";
import http from "http";

const BACKEND_URL = "http://localhost:8020";

console.log("\n╔════════════════════════════════════════════════════════════╗");
console.log("║         COMPREHENSIVE BACKEND HEALTH CHECK                 ║");
console.log("╚════════════════════════════════════════════════════════════╝\n");

let testsPassed = 0;
let testsFailed = 0;

// ═════════════════════════════════════════════════════════════════
// TEST 1: Health Endpoint
// ═════════════════════════════════════════════════════════════════
console.log("📋 TEST 1: REST Health Endpoint\n");

const healthTest = new Promise((resolve) => {
  http.get(`${BACKEND_URL}/health`, (res) => {
    let data = "";
    res.on("data", (chunk) => (data += chunk));
    res.on("end", () => {
      try {
        const json = JSON.parse(data);
        if (res.statusCode === 200 && json.status === "ok") {
          console.log("✓ [PASS] Health endpoint working");
          console.log(`  → Response: ${data}`);
          testsPassed++;
        } else {
          console.log("✗ [FAIL] Health endpoint returned unexpected status");
          testsFailed++;
        }
      } catch (e) {
        console.log("✗ [FAIL] Health endpoint returned invalid JSON");
        testsFailed++;
      }
      resolve();
    });
  }).on("error", (e) => {
    console.log(`✗ [FAIL] Health endpoint error: ${e.message}`);
    testsFailed++;
    resolve();
  });
});

await healthTest;

// ═════════════════════════════════════════════════════════════════
// TEST 2: Socket Connection
// ═════════════════════════════════════════════════════════════════
console.log("\n📋 TEST 2: Socket.io Connection\n");

const socket = io(BACKEND_URL, {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 3,
});

const socketTest = new Promise((resolve) => {
  const timeout = setTimeout(() => {
    console.log("✗ [FAIL] Socket connection timeout (5 seconds)");
    testsFailed++;
    socket.disconnect();
    resolve();
  }, 5000);

  socket.on("connect", () => {
    clearTimeout(timeout);
    if (socket.connected) {
      console.log("✓ [PASS] Socket connected");
      console.log(`  → Socket ID: ${socket.id}`);
      testsPassed++;
    }

    // ═════════════════════════════════════════════════════════════════
    // TEST 3: Connected Event
    // ═════════════════════════════════════════════════════════════════
    console.log("\n📋 TEST 3: Connected Event\n");

    socket.once("connected", (data) => {
      console.log("✓ [PASS] Connected event received");
      console.log(`  → Message: ${data.message}`);
      testsPassed++;

      // ═════════════════════════════════════════════════════════════════
      // TEST 4: Pod Initialization
      // ═════════════════════════════════════════════════════════════════
      console.log("\n📋 TEST 4: Pod Initialization (K8s)\n");

      socket.emit("init", {
        repliId: "health-check-test",
        userId: "health-check-user",
      }, (response) => {
        if (response?.success) {
          console.log("✓ [PASS] Pod initialization successful");
          console.log(`  → Pod Name: ${response.podName}`);
          console.log(`  → Pod Status: ${response.podStatus}`);
          testsPassed++;

          // ═════════════════════════════════════════════════════════════════
          // TEST 5: File Operations
          // ═════════════════════════════════════════════════════════════════
          console.log("\n📋 TEST 5: File Operations\n");

          socket.emit("createFile", {
            repliId: "health-check-test",
            filePath: "health-check.txt",
            content: "Health check passed!",
          }, (createRes) => {
            if (createRes?.success) {
              console.log("✓ [PASS] File creation successful");
              testsPassed++;

              socket.emit("fetchContent", {
                repliId: "health-check-test",
                filePath: "health-check.txt",
              }, (fetchRes) => {
                if (fetchRes?.success && fetchRes.content === "Health check passed!") {
                  console.log("✓ [PASS] File fetch successful");
                  console.log(`  → Content: ${fetchRes.content}`);
                  testsPassed++;
                } else {
                  console.log("✗ [FAIL] File fetch failed");
                  testsFailed++;
                }

                // ═════════════════════════════════════════════════════════════════
                // FINAL SUMMARY
                // ═════════════════════════════════════════════════════════════════
                console.log("\n╔════════════════════════════════════════════════════════════╗");
                console.log("║                    HEALTH CHECK SUMMARY                    ║");
                console.log("╚════════════════════════════════════════════════════════════╝\n");

                const total = testsPassed + testsFailed;
                const percentage = total > 0 ? Math.round((testsPassed / total) * 100) : 0;

                console.log(`   ✓ Tests Passed: ${testsPassed}/${total}`);
                console.log(`   ✗ Tests Failed: ${testsFailed}/${total}`);
                console.log(`   📊 Success Rate: ${percentage}%\n`);

                if (testsFailed === 0) {
                  console.log("   🎉 ALL TESTS PASSED! Backend is fully operational.\n");
                } else {
                  console.log(
                    `   ⚠️  ${testsFailed} test(s) failed. Please review the logs above.\n`
                  );
                }

                socket.disconnect();
                process.exit(testsFailed > 0 ? 1 : 0);
              });
            } else {
              console.log("✗ [FAIL] File creation failed");
              testsFailed++;
              console.log("\n╔════════════════════════════════════════════════════════════╗");
              console.log("║                    HEALTH CHECK SUMMARY                    ║");
              console.log("╚════════════════════════════════════════════════════════════╝\n");
              console.log(`   ✓ Tests Passed: ${testsPassed}`);
              console.log(`   ✗ Tests Failed: ${testsFailed}\n`);
              socket.disconnect();
              process.exit(1);
            }
          });
        } else {
          console.log("✗ [FAIL] Pod initialization failed");
          testsFailed++;
        }
      });
    });
  });

  socket.on("connect_error", (error) => {
    clearTimeout(timeout);
    console.log(`✗ [FAIL] Socket connection error: ${error.message}`);
    testsFailed++;
    resolve();
  });
});

await socketTest;
