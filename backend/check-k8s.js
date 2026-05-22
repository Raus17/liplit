#!/usr/bin/env node
/**
 * Kubernetes Pod Diagnostic Tool
 * Usage: node check-k8s.js [podName]
 * Lists all pods and their status
 */

import k8s from "@kubernetes/client-node";

const kubeConfig = new k8s.KubeConfig();
const namespace = process.env.K8S_NAMESPACE || "default";

try {
  kubeConfig.loadFromDefault();
} catch (error) {
  console.error("❌ Failed to load Kubernetes config:", error.message);
  console.error("\n⚠️  Make sure:");
  console.error("   1. kubectl is installed");
  console.error("   2. You're connected to a cluster (kubectl cluster-info)");
  console.error("   3. You have ~/.kube/config configured");
  process.exit(1);
}

const k8sApi = kubeConfig.makeApiClient(k8s.CoreV1Api);

async function checkPods() {
  try {
    console.log(`\n📋 Checking pods in namespace: ${namespace}\n`);
    
    const res = await k8sApi.listNamespacedPod(namespace);
    const pods = res.body.items || [];

    if (pods.length === 0) {
      console.log("   ℹ️  No pods found in this namespace\n");
      return;
    }

    // Filter to user-pod-* pods
    const userPods = pods.filter((p) => p.metadata?.name?.startsWith("user-pod-"));

    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("USER PODS:");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

    if (userPods.length === 0) {
      console.log("   ℹ️  No user pods found");
    } else {
      userPods.forEach((pod) => {
        const status = pod.status || {};
        const phase = status.phase || "Unknown";
        const conditions = status.conditions || [];
        const ready = conditions.find((c) => c.type === "Ready");
        const containers = conditions.find((c) => c.type === "ContainersReady");
        const name = pod.metadata?.name;

        const statusIcon = phase === "Running" ? "✓" : "⏳";
        const readyIcon = ready?.status === "True" ? "✓" : "✗";
        const containerIcon = containers?.status === "True" ? "✓" : "✗";

        console.log(`\n📦 ${name}`);
        console.log(`   Phase: ${statusIcon} ${phase}`);
        console.log(`   Ready: ${readyIcon} ${ready?.status || "Unknown"}`);
        console.log(`   Containers: ${containerIcon} ${containers?.status || "Unknown"}`);

        // Show container status
        if (status.containerStatuses) {
          console.log(`   Containers:`);
          status.containerStatuses.forEach((cs) => {
            const icon = cs.ready ? "✓" : "✗";
            const state = cs.state?.running ? "Running" : 
                         cs.state?.waiting ? `Waiting: ${cs.state.waiting.reason}` :
                         cs.state?.terminated ? `Terminated: ${cs.state.terminated.reason}` :
                         "Unknown";
            console.log(`      ${icon} ${cs.name}: ${state}`);
            if (cs.lastState?.terminated) {
              console.log(`         Last exit code: ${cs.lastState.terminated.exitCode}`);
            }
          });
        }

        // Show events
        console.log(`   Age: ${getAge(pod.metadata?.creationTimestamp)}`);
      });
    }

    console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("ALL PODS:");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    pods.forEach((pod) => {
      const phase = pod.status?.phase || "Unknown";
      const icon = phase === "Running" ? "✓" : phase === "Pending" ? "⏳" : "✗";
      console.log(`${icon} ${pod.metadata?.name} - ${phase}`);
    });
    console.log("");

  } catch (error) {
    console.error("❌ Error listing pods:", error.message);
    process.exit(1);
  }
}

function getAge(creationTimestamp) {
  if (!creationTimestamp) return "Unknown";
  const created = new Date(creationTimestamp);
  const now = new Date();
  const seconds = Math.floor((now - created) / 1000);
  
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h`;
}

checkPods();
