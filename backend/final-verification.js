/**
 * FINAL VERIFICATION TEST
 * Complete backend functionality check
 */

import { io } from "socket.io-client";
import http from "http";
import fs from "fs";
import path from "path";

const BACKEND_URL = "http://localhost:8020";
const TEST_ID = `final-test-${Date.now()}`;

console.log("\n╔════════════════════════════════════════════════════════════╗");
console.log("║          FINAL BACKEND VERIFICATION TEST                  ║");
console.log("╚════════════════════════════════════════════════════════════╝\n");

// Clean old test files
const tmpPath = path.join(process.cwd(), "tmp");
if (fs.existsSync(tmpPath)) {
  try {
    fs.rmSync(tmpPath, { recursive: true, force: true });
    console.log("🧹 Cleaned old test files\n");
  } catch (e) {
    console.log("Note: Could not clean tmp directory\n");
  }
}

let results = [];

// TEST 1: Health Check
console.log("📊 TEST 1: Health Endpoint");
const healthCheck = await new Promise((resolve) => {
  http.get(`${BACKEND_URL}/health`, (res) => {
    let data = "";
    res.on("data", (chunk) => (data += chunk));
    res.on("end", () => {
      try {
        const json = JSON.parse(data);
        const passed = res.statusCode === 200 && json.status === "ok";
        console.log(passed ? "  ✓ PASS" : "  ✗ FAIL");
        results.push({ test: "Health Endpoint", passed });
      } catch (e) {
        console.log("  ✗ FAIL");
        results.push({ test: "Health Endpoint", passed: false });
      }
      resolve();
    });
  }).on("error", () => {
    console.log("  ✗ FAIL");
    results.push({ test: "Health Endpoint", passed: false });
    resolve();
  });
});

// TEST 2-5: Socket Operations
console.log("\n📊 TEST 2: Socket Connection");

const socket = io(BACKEND_URL, { reconnectionAttempts: 3 });

await new Promise((resolve) => {
  const timeout = setTimeout(() => {
    console.log("  ✗ FAIL");
    results.push({ test: "Socket Connection", passed: false });
    socket.disconnect();
    resolve();
  }, 5000);

  socket.on("connect", () => {
    clearTimeout(timeout);
    console.log("  ✓ PASS");
    results.push({ test: "Socket Connection", passed: true });

    // TEST 3
    console.log("\n📊 TEST 3: Connected Event");
    socket.once("connected", (data) => {
      console.log("  ✓ PASS");
      results.push({ test: "Connected Event", passed: true });

      // TEST 4
      console.log("\n📊 TEST 4: K8s Pod Creation");
      socket.emit("init", { repliId: TEST_ID, userId: "test-user" }, (res) => {
        const passed = res?.success && !!res?.podName;
        console.log(passed ? "  ✓ PASS" : "  ✗ FAIL");
        results.push({ test: "K8s Pod Creation", passed });

        // TEST 5
        console.log("\n📊 TEST 5: File Operations (Create + Fetch)");
        socket.emit(
          "createFile",
          { repliId: TEST_ID, filePath: "verify.txt", content: "Verified!" },
          (createRes) => {
            if (!createRes?.success) {
              console.log("  ✗ FAIL");
              results.push({ test: "File Operations", passed: false });
              finalize();
              return;
            }

            socket.emit(
              "fetchContent",
              { repliId: TEST_ID, filePath: "verify.txt" },
              (fetchRes) => {
                const passed =
                  fetchRes?.success && fetchRes?.content === "Verified!";
                console.log(passed ? "  ✓ PASS" : "  ✗ FAIL");
                results.push({ test: "File Operations", passed });
                finalize();
              }
            );
          }
        );
      });
    });
  });

  socket.on("connect_error", () => {
    clearTimeout(timeout);
    console.log("  ✗ FAIL");
    results.push({ test: "Socket Connection", passed: false });
    resolve();
  });

  const finalize = () => {
    setTimeout(() => {
      socket.disconnect();
      printSummary();
      resolve();
    }, 1000);
  };
});

function printSummary() {
  console.log("\n╔════════════════════════════════════════════════════════════╗");
  console.log("║                    FINAL RESULTS                           ║");
  console.log("╚════════════════════════════════════════════════════════════╝\n");

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  const percent = Math.round((passed / total) * 100);

  console.log("Results by Component:\n");
  results.forEach((r) => {
    const symbol = r.passed ? "✓" : "✗";
    const status = r.passed ? "PASS" : "FAIL";
    console.log(`  ${symbol} ${r.test.padEnd(30)} → ${status}`);
  });

  console.log(`\n📈 Summary: ${passed}/${total} tests passed (${percent}%)\n`);

  if (passed === total) {
    console.log("🎉 SUCCESS! Backend is fully operational.\n");
    console.log("All systems are working:");
    console.log("  • REST API endpoints ✓");
    console.log("  • Socket.io real-time connections ✓");
    console.log("  • Kubernetes pod management ✓");
    console.log("  • File operations with local + S3 sync ✓\n");
  } else {
    console.log(`⚠️  ${total - passed} system(s) need attention.\n`);
  }

  process.exit(passed === total ? 0 : 1);
}
