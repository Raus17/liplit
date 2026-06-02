# Terminal Security Restrictions

## Overview
The terminal has been secured to prevent users from accessing files outside their working directory, protecting sensitive files like `.env`, API keys, and other secrets.

## How It Works

### 1. Initial Directory Lock
- Terminal opens in the specified `workingDir` (default: `/workspace`)
- Users start already in their restricted directory
- Example: `Terminal Connected to pod (restricted to /workspace)`

### 2. Directory Traversal Prevention
Users **cannot** escape the working directory by:
- `cd ../` - going up to parent directories
- `cd /etc` - jumping to system directories  
- `cd /home` - accessing other users' files
- `cd /root` - accessing root directories

Attempting these commands will show:
```
⛔ Access denied: Cannot navigate outside project directory (/workspace)
```

### 3. Blocked Commands
The following dangerous commands are **blocked entirely**:

| Command | Purpose |
|---------|---------|
| `sudo` | Elevate privileges |
| `su` | Switch user |
| `chroot` | Change root directory |
| `mount` | Mount filesystems |
| `umount` | Unmount filesystems |
| `systemctl` | Control system services |
| `service` | Manage services |
| `docker` | Access container engine |
| `kubectl` | Access Kubernetes directly |

Attempting blocked commands shows:
```
⛔ Command not allowed (violates sandbox restrictions)
```

## Configuration

### Setting Working Directory
When creating a terminal, specify the `workingDir`:

```javascript
socket.emit('terminal:create', {
  repliId: 'user-123',
  cols: 80,
  rows: 30,
  workingDir: '/app'  // Users restricted to /app
});
```

### Default Working Directory
If not specified, defaults to `/workspace`

## Examples

✅ **ALLOWED:**
```bash
# Navigate within workspace
cd src
cd ../other-folder
ls -la
cat file.txt
npm install
pip install

# View allowed files
cat package.json
ls
pwd
```

❌ **BLOCKED:**
```bash
# Cannot escape sandbox
cd /
cd /etc
cd ../../../
cat /etc/passwd

# Dangerous commands
sudo cat file
su - root
mount /mnt
chroot /tmp
```

## Security Benefits
- 🔒 **Prevents accidental exposure** of secrets in parent directories
- 🛡️ **Blocks privilege escalation** attempts
- 📁 **Isolates each user** to their project directory
- 🚫 **Prevents system access** via blocked commands

## Files Protected
By default, users cannot access:
```
/.env              (root level env file)
/etc/passwd        (system users)
/root/.ssh         (administrator credentials)
/home/             (other users)
../../../.keys     (parent directory secrets)
```

## Testing Security

Test the restrictions in terminal:

```bash
# This should fail
cd /

# This should fail  
sudo whoami

# This should work
pwd
ls
cat package.json
```

If restrictions work correctly, you'll see permission errors for escape attempts.
