@echo off
REM Quick Start Script for Replit Clone Kubernetes Deployment (Windows)
REM Usage: setup.bat [--build] [--tunnel]

setlocal enabledelayedexpansion

REM Parse arguments
set BUILD_IMAGE=false
set START_TUNNEL=false

for %%A in (%*) do (
    if "%%A"=="--build" set BUILD_IMAGE=true
    if "%%A"=="--tunnel" set START_TUNNEL=true
)

REM Colors (using ANSI codes)
for /F %%A in ('echo prompt $H ^| cmd') do set "BS=%%A"

echo.
echo ╔════════════════════════════════════════════════════════╗
echo ║ Replit Clone Kubernetes Setup                          ║
echo ╚════════════════════════════════════════════════════════╝
echo.

REM Check prerequisites
echo [INFO] Checking Prerequisites...
where minikube >nul 2>&1 || (
    echo [ERROR] minikube is not installed
    exit /b 1
)
echo [INFO] minikube found ✓

where kubectl >nul 2>&1 || (
    echo [ERROR] kubectl is not installed
    exit /b 1
)
echo [INFO] kubectl found ✓

where docker >nul 2>&1 || (
    echo [ERROR] docker is not installed
    exit /b 1
)
echo [INFO] docker found ✓

REM Check minikube status
echo.
echo [INFO] Checking Minikube Status...
minikube status >nul 2>&1
if errorlevel 1 (
    echo [WARN] Minikube not running. Starting...
    minikube start --cpus=4 --memory=4096
) else (
    echo [INFO] Minikube is running ✓
)

REM Enable ingress addon
echo.
echo [INFO] Enabling Ingress Addon...
minikube addons enable ingress
echo [INFO] Waiting for ingress controller...
timeout /t 5 /nobreak

REM Build Docker image
if "%BUILD_IMAGE%"=="true" (
    echo.
    echo [INFO] Building Docker Image...
    echo [INFO] Building for minikube...
    minikube image build -t replit-backend:latest .
    echo [INFO] Docker image built ✓
) else (
    echo [INFO] Skipping image build (use --build to rebuild^)
)

REM Ask for AWS credentials
echo.
echo ╔════════════════════════════════════════════════════════╗
echo ║ AWS Credentials Configuration                          ║
echo ╚════════════════════════════════════════════════════════╝
echo.

if not defined AWS_REGION (
    set /p AWS_REGION="Enter AWS Region [us-east-1]: "
    if "!AWS_REGION!"=="" set AWS_REGION=us-east-1
)

if not defined AWS_ACCESS_KEY_ID (
    set /p AWS_ACCESS_KEY_ID="Enter AWS Access Key ID: "
)

if not defined AWS_SECRET_ACCESS_KEY (
    set /p AWS_SECRET_ACCESS_KEY="Enter AWS Secret Access Key: "
)

if not defined S3_BUCKET (
    set /p S3_BUCKET="Enter S3 Bucket Name: "
)

REM Deploy manifests
echo.
echo [INFO] Deploying Kubernetes Manifests...
echo [INFO] Creating namespace and RBAC...
kubectl apply -f k8s/01-namespace-rbac.yaml

echo [INFO] Creating ConfigMap...
kubectl apply -f k8s/02-configmap.yaml

REM Create temporary secret manifest file
echo [INFO] Creating Secret with AWS credentials...
setlocal
(
    echo apiVersion: v1
    echo kind: Secret
    echo metadata:
    echo   name: replit-aws-credentials
    echo   namespace: replit-ns
    echo type: Opaque
    echo stringData:
    echo   AWS_REGION: "!AWS_REGION!"
    echo   AWS_ACCESS_KEY_ID: "!AWS_ACCESS_KEY_ID!"
    echo   AWS_SECRET_ACCESS_KEY: "!AWS_SECRET_ACCESS_KEY!"
    echo   S3_BUCKET: "!S3_BUCKET!"
) > "%temp%\secret-temp.yaml"
endlocal

kubectl apply -f "%temp%\secret-temp.yaml"
del "%temp%\secret-temp.yaml"

echo [INFO] Deploying backend...
kubectl apply -f k8s/04-deployment.yaml

echo [INFO] Creating service...
kubectl apply -f k8s/05-service.yaml

echo [INFO] Creating ingress...
kubectl apply -f k8s/06-ingress.yaml

REM Wait for deployment
echo.
echo [INFO] Waiting for backend pods to be ready...
kubectl wait --for=condition=available --timeout=300s deployment/replit-backend -n replit-ns 2>nul

REM Get deployment info
echo.
echo ╔════════════════════════════════════════════════════════╗
echo ║ Deployment Information                                 ║
echo ╚════════════════════════════════════════════════════════╝
echo.

for /f "tokens=*" %%I in ('minikube ip') do set MINIKUBE_IP=%%I
echo Minikube IP: %MINIKUBE_IP%
echo Ingress Host: replit.local
echo API Endpoint: http://replit.local
echo Health Check: http://replit.local/health

REM Check hosts file
echo.
echo [INFO] Configuring Local DNS...
echo [INFO] Add this to your hosts file if not already present:
echo.
echo 127.0.0.1  replit.local
echo.
echo File location: C:\Windows\System32\drivers\etc\hosts
echo (Requires Administrator privileges to edit^)

REM Verify deployment
echo.
echo [INFO] Verifying Deployment...
echo.
echo === Pods ===
kubectl get pods -n replit-ns

echo.
echo === Services ===
kubectl get svc -n replit-ns

echo.
echo === Ingress ===
kubectl get ingress -n replit-ns

REM Start tunnel if requested
if "%START_TUNNEL%"=="true" (
    echo.
    echo [INFO] Starting Minikube Tunnel...
    echo [INFO] Tunnel running - keep this window open!
    minikube tunnel
) else (
    echo.
    echo ╔════════════════════════════════════════════════════════╗
    echo ║ ✅ Setup Complete!                                     ║
    echo ╚════════════════════════════════════════════════════════╝
    echo.
    echo Next steps:
    echo.
    echo 1. Test health endpoint:
    echo    curl http://replit.local/health
    echo.
    echo 2. View logs:
    echo    kubectl logs -f -n replit-ns deployment/replit-backend
    echo.
    echo 3. Start minikube tunnel (in a new terminal):
    echo    minikube tunnel
    echo.
    echo 4. Connect your frontend to: ws://replit.local
)

endlocal
