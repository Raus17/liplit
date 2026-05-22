# Replit Clone - Kubernetes Deployment Guide

## Overview
This guide walks you through deploying the Replit Clone backend to a **Minikube** Kubernetes cluster with:
- ✅ Docker image (node:22-alpine) 
- ✅ Per-user pod creation via K8s API
- ✅ Auto-cleanup after 5-min idle timeout
- ✅ 512Mi RAM, 5Gi storage per deployment  
- ✅ Socket.io WebSocket support via Ingress
- ✅ Nginx Ingress Controller routing

---

## Prerequisites

1. **Minikube installed** - [Install Guide](https://minikube.sigs.k8s.io/docs/start/)
2. **kubectl installed** - Usually bundled with Minikube
3. **Docker installed** - For building images
4. **AWS credentials** - S3 bucket access

---

## Step 1: Start Minikube with Ingress Add-on

```bash
# Start minikube
minikube start --cpus=4 --memory=4096

# Enable ingress addon  
minikube addons enable ingress

# Verify ingress is running
kubectl get pods -n ingress-nginx
```

**Expected Output:**
```
NAMESPACE       NAME                                      READY   STATUS    RESTARTS   AGE
ingress-nginx   ingress-nginx-controller-xxxxx            1/1     Running   0          30s
```

---

## Step 2: Build Docker Image for Minikube

```bash
# Navigate to backend directory
cd d:\NodeJS\day5\backend

# Build image and push to minikube
minikube image build -t replit-backend:latest .

# Verify image in minikube
minikube image ls | grep replit-backend
```

**Alternative (if above fails):**
```bash
# Use Docker to build and push to minikube
eval $(minikube docker-env)
docker build -t replit-backend:latest .
```

---

## Step 3: Configure AWS Credentials

Edit the Secret manifest with your AWS credentials:

```bash
# Edit secret file
# File: k8s/03-secret.yaml

# Replace these values:
AWS_REGION: "us-east-1"  # Your AWS region
AWS_ACCESS_KEY_ID: "your-access-key-id"
AWS_SECRET_ACCESS_KEY: "your-secret-access-key"  
S3_BUCKET: "your-bucket-name"
```

**⚠️ Security Note:**
- These credentials are stored as base64-encoded K8s Secrets (not encrypted at rest by default)
- For production, use:
  - Sealed Secrets
  - External Secrets Operator
  - AWS IAM roles

---

## Step 4: Deploy to Kubernetes

### Apply manifests in order:

```bash
# 1. Create namespace and RBAC
kubectl apply -f k8s/01-namespace-rbac.yaml

# 2. Create ConfigMap
kubectl apply -f k8s/02-configmap.yaml

# 3. Create Secret with AWS credentials
kubectl apply -f k8s/03-secret.yaml

# 4. Deploy backend
kubectl apply -f k8s/04-deployment.yaml

# 5. Create service
kubectl apply -f k8s/05-service.yaml

# 6. Create ingress
kubectl apply -f k8s/06-ingress.yaml
```

**Or apply all at once:**
```bash
kubectl apply -f k8s/
```

### Verify deployment:
```bash
# Check pods
kubectl get pods -n replit-ns

# Check service
kubectl get svc -n replit-ns

# Check ingress
kubectl get ingress -n replit-ns

# Check events
kubectl describe pod -n replit-ns
```

**Expected Output:**
```
NAMESPACE   NAME                            READY   STATUS    RESTARTS   AGE
replit-ns   replit-backend-xxxxx            1/1     Running   0          10s
replit-ns   replit-backend-yyyyy            1/1     Running   0          10s
```

---

## Step 5: Configure Local DNS (or Use IP)

### Option A: Add to `/etc/hosts` (Recommended for localhost)
```bash
# Get ingress IP (should be minikube IP)
kubectl get ingress replit-backend-ingress -n replit-ns

# Windows hosts file: C:\Windows\System32\drivers\etc\hosts
# Add this line:
127.0.0.1  replit.local

# macOS/Linux hosts file: /etc/hosts
# Add this line:
127.0.0.1  replit.local
```

### Option B: Use Minikube IP directly
```bash
# Get minikube IP
minikube ip

# Access via: http://<minikube-ip>
```

---

## Step 6: Enable Minikube Ingress on localhost (Windows)

On Windows, you need to tunnel ingress connections:

```bash
# In a separate terminal, run:
minikube tunnel

# Keep this running - it maps minikube ingress to localhost
# Output: ✓ Tunnel successfully started
```

---

## Step 7: Test the Deployment

### Test health endpoint:
```bash
curl http://replit.local/health

# Expected response:
# {"status":"ok","timestamp":"2026-05-18T10:30:00.000Z"}
```

### Test Socket.io connection:
Use your frontend app or test with:
```bash
# Frontend should connect to ws://replit.local
# Socket.io will automatically upgrade to WebSocket
```

---

## Step 8: Monitor & Debug

### View logs:
```bash
# View pod logs
kubectl logs -n replit-ns deployment/replit-backend -f

# View specific pod logs
kubectl logs -n replit-ns <pod-name> -f

# View previous pod logs
kubectl logs -n replit-ns <pod-name> --previous
```

### Check pod status:
```bash
# Describe pod
kubectl describe pod -n replit-ns <pod-name>

# Get pod details
kubectl get pod -n replit-ns <pod-name> -o yaml
```

### Check user pods created:
```bash
# View all pods created by users
kubectl get pods -n replit-ns -l app=replit-user-pod

# These should auto-delete after 5 minutes of idle time
```

### Exec into pod (debugging):
```bash
kubectl exec -it -n replit-ns <pod-name> -- sh
```

---

## Step 9: Cleanup & Reset

### Delete specific namespace:
```bash
kubectl delete namespace replit-ns

# This will cascade delete all resources inside
```

### Delete specific resource:
```bash
kubectl delete deployment replit-backend -n replit-ns
kubectl delete svc replit-backend-service -n replit-ns
kubectl delete ingress replit-backend-ingress -n replit-ns
```

### Reset minikube completely:
```bash
minikube delete

# Then restart:
minikube start
```

---

## Common Issues & Troubleshooting

### Issue 1: Pods stuck in `CrashLoopBackOff`
```bash
# Check logs
kubectl logs -n replit-ns <pod-name>

# Likely causes:
# - AWS credentials invalid
# - Node.js dependencies not installed
# - Image not built correctly
```

**Solution:**
```bash
# Rebuild image
minikube image build -t replit-backend:latest .

# Update deployment
kubectl rollout restart deployment/replit-backend -n replit-ns
```

### Issue 2: Can't reach ingress at `replit.local`

**On Windows:**
```bash
# Make sure minikube tunnel is running in another terminal
minikube tunnel

# If still not working:
minikube ip
# Then edit hosts file and use the IP
```

**On macOS/Linux:**
```bash
# Try without tunnel
curl http://replit.local/health
```

### Issue 3: Socket.io WebSocket not upgrading from polling
```bash
# Check ingress supports WebSocket
# Add to 06-ingress.yaml if needed:

annotations:
  nginx.ingress.kubernetes.io/websocket-services: "replit-backend-service"
  nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
  nginx.ingress.kubernetes.io/proxy-send-timeout: "3600"

# Then reapply:
kubectl apply -f k8s/06-ingress.yaml
```

### Issue 4: K8s API connection error
```bash
# Backend can't connect to K8s API
# Check ServiceAccount RBAC:
kubectl get clusterrole replit-backend-role
kubectl get clusterrolebinding replit-backend-rolebinding

# Check pod has correct service account:
kubectl get pod -n replit-ns <pod-name> -o yaml | grep serviceAccount
```

---

## Performance Tuning

### Increase pod limits for user sessions:
Edit `04-deployment.yaml`:
```yaml
resources:
  requests:
    memory: "512Mi"     # Increase request
    cpu: "250m"
  limits:
    memory: "1Gi"       # Increase limit
    cpu: "1000m"
```

### Increase volume size:
```yaml
volumes:
  - name: tmp-storage
    emptyDir:
      sizeLimit: 10Gi   # Increase from 5Gi
```

### Adjust idle timeout:
Edit `index.js`:
```javascript
const IDLE_TIMEOUT = 10 * 60 * 1000; // Change to 10 minutes
```

---

## Production Checklist

- [ ] Use proper image registry (Docker Hub, ECR, GCR)
- [ ] Implement secrets encryption at rest
- [ ] Add resource quotas per namespace
- [ ] Set up pod autoscaling (HPA)
- [ ] Configure persistent volumes for data
- [ ] Add network policies
- [ ] Implement distributed tracing/logging
- [ ] Use certificate manager for HTTPS
- [ ] Add health checks and monitoring
- [ ] Implement backup strategy for S3 data

---

## Next Steps

1. **Building for multiple languages**: Update the backend to detect language in `repliId` and create pods with different base images
2. **Persistent storage**: Replace `emptyDir` with persistent volumes for user workspaces
3. **Scaling**: Add HorizontalPodAutoscaler for automatic scaling
4. **Monitoring**: Add Prometheus metrics and Grafana dashboard

---

## Useful Commands Reference

```bash
# General
kubectl cluster-info
kubectl get nodes
kubectl get namespaces

# Deployments
kubectl get deployments -n replit-ns
kubectl describe deployment replit-backend -n replit-ns
kubectl rollout status deployment/replit-backend -n replit-ns
kubectl rollout restart deployment/replit-backend -n replit-ns

# Pods
kubectl get pods -n replit-ns -w  # Watch
kubectl logs -f -n replit-ns deployment/replit-backend
kubectl port-forward -n replit-ns svc/replit-backend-service 5000:80

# Services & Ingress
kubectl get svc -n replit-ns
kubectl get ingress -n replit-ns

# Events
kubectl get events -n replit-ns --sort-by='.lastTimestamp'

# YAML output
kubectl get pod <name> -n replit-ns -o yaml
kubectl get deployment replit-backend -n replit-ns -o yaml
```

---

**Happy deploying! 🚀**
