#!/usr/bin/env node
/**
 * Minikube Debug Helper
 * Usage: node debug-pod.js [action] [podName]
 * Examples:
 *   node debug-pod.js logs
 *   node debug-pod.js logs user-pod-test
 *   node debug-pod.js describe
 *   node debug-pod.js tail user-pod-test
 *   node debug-pod.js events
 */

import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);
const namespace = process.env.K8S_NAMESPACE || "default";

const args = process.argv.slice(2);
const action = args[0] || "help";
const podName = args[1];

async function runCommand(cmd, description) {
  try {
    console.log(`\n🔍 ${description}...`);
    console.log(`   $ ${cmd}\n`);
    const { stdout, stderr } = await execAsync(cmd);
    if (stdout) console.log(stdout);
    if (stderr) console.error("⚠️  ", stderr);
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
  }
}

async function main() {
  // Check if minikube is running
  try {
    const { stdout } = await execAsync("minikube status");
    if (!stdout.includes("Running")) {
      console.error("❌ Minikube is not running. Start it with: minikube start");
      process.exit(1);
    }
  } catch (error) {
    console.error("❌ Minikube not found. Install it or start with: minikube start");
    process.exit(1);
  }

  switch (action.toLowerCase()) {
    case "logs":
      const logPodName = podName || await getFirstUserPod();
      if (logPodName) {
        await runCommand(
          `kubectl logs ${logPodName} -n ${namespace}`,
          `Viewing logs for ${logPodName}`
        );
      }
      break;

    case "tail":
    case "follow":
      const tailPodName = podName || await getFirstUserPod();
      if (tailPodName) {
        await runCommand(
          `kubectl logs -f ${tailPodName} -n ${namespace}`,
          `Tailing logs for ${tailPodName} (Ctrl+C to stop)`
        );
      }
      break;

    case "describe":
      const descPodName = podName || await getFirstUserPod();
      if (descPodName) {
        await runCommand(
          `kubectl describe pod ${descPodName} -n ${namespace}`,
          `Describing pod ${descPodName}`
        );
      }
      break;

    case "events":
      await runCommand(
        `kubectl get events -n ${namespace} --sort-by='.lastTimestamp'`,
        "Recent Kubernetes events"
      );
      break;

    case "status":
      await runCommand(
        `kubectl get pods -n ${namespace}`,
        "Pod status in namespace"
      );
      break;

    case "watch":
      await runCommand(
        `kubectl get pods -n ${namespace} --watch`,
        "Watching pods (Ctrl+C to stop)"
      );
      break;

    case "shell":
      const shellPodName = podName || await getFirstUserPod();
      if (shellPodName) {
        console.log(`\n🔌 Connecting to pod ${shellPodName}...`);
        console.log(`   $ kubectl exec -it ${shellPodName} -n ${namespace} -- /bin/bash\n`);
        
        // Execute in current process (keep terminal open)
        const { spawn } = await import("child_process");
        const child = spawn("kubectl", [
          "exec", "-it", shellPodName, "-n", namespace, "--", "/bin/bash"
        ]);
        child.stdout?.pipe(process.stdout);
        child.stderr?.pipe(process.stderr);
        process.stdin.pipe(child.stdin);
      }
      break;

    case "port-forward":
      const pfPodName = podName || await getFirstUserPod();
      if (pfPodName) {
        console.log(`\n🔌 Port-forwarding ${pfPodName}:5000 → localhost:5000`);
        console.log(`   $ kubectl port-forward ${pfPodName} 5000:5000 -n ${namespace}\n`);
        await runCommand(
          `kubectl port-forward ${pfPodName} 5000:5000 -n ${namespace}`,
          `Port forward`
        );
      }
      break;

    case "delete":
      const delPodName = podName || await getFirstUserPod();
      if (delPodName) {
        console.log(`\n⚠️  Deleting pod ${delPodName}...`);
        await runCommand(
          `kubectl delete pod ${delPodName} -n ${namespace}`,
          "Deleting pod"
        );
      }
      break;

    case "help":
    default:
      console.log(`
╔═══════════════════════════════════════════════════════════════════════════╗
║                    Minikube Debug Helper v1.0                             ║
╚═══════════════════════════════════════════════════════════════════════════╝

USAGE:
  node debug-pod.js [action] [podName]

ACTIONS:
  logs                 Show pod logs (uses first user-pod if not specified)
  tail                 Follow pod logs in real-time  
  describe             Show detailed pod info
  events               Show recent K8s events
  status               List all pods
  watch                Watch pods status (real-time)
  shell                Open bash shell in pod
  port-forward         Forward pod port to localhost:5000
  delete               Delete a pod
  help                 Show this help

EXAMPLES:
  node debug-pod.js logs                     # View logs of first user pod
  node debug-pod.js logs user-pod-test       # View logs of specific pod
  node debug-pod.js tail user-pod-test       # Follow logs live
  node debug-pod.js describe user-pod-test   # Show pod details
  node debug-pod.js shell user-pod-test      # Connect to pod shell
  node debug-pod.js events                   # Show all events
  node debug-pod.js watch                    # Watch all pods
  node debug-pod.js port-forward user-pod-test

NOTES:
  - Make sure minikube is running: minikube start
  - Uses namespace: "${namespace}"
  - If podName omitted, uses first user-pod found
  - Press Ctrl+C to stop tail/watch/shell commands

KUBERNETES CHEATSHEET:
  kubectl get pods                           # List pods
  kubectl describe pod <name>                # Show pod details
  kubectl logs <pod>                         # View logs
  kubectl logs <pod> --previous              # View previous logs (if crashed)
  kubectl exec -it <pod> -- /bin/bash        # Shell into pod
  kubectl port-forward <pod> 5000:5000       # Forward port
  kubectl delete pod <pod>                   # Delete pod
  kubectl get events --sort-by='.lastTimestamp'  # Show events

`);
  }
}

async function getFirstUserPod() {
  try {
    const { stdout } = await execAsync(
      `kubectl get pods -n ${namespace} -o jsonpath='{.items[0].metadata.name}' -l app=replit-user-pod`
    );
    if (stdout) {
      console.log(`ℹ️  Using pod: ${stdout}`);
      return stdout;
    }
  } catch (error) {
    console.error("❌ No user pods found. Create one first.");
  }
  return null;
}

main().catch(console.error);
