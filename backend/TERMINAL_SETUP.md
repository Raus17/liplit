# Backend Terminal - node-pty Integration

A pseudo terminal powered by `node-pty` and `Socket.io` that allows you to interact with your backend from a browser.

## Features

- 🖥️ **Pseudo Terminal**: Real shell access via node-pty
- 🔌 **WebSocket Communication**: Real-time bidirectional communication via Socket.io
- 🎨 **XTerm UI**: Beautiful terminal interface with xterm.js
- 📱 **Responsive**: Works on all screen sizes
- ⌨️ **Full Shell Support**: Windows PowerShell or Unix bash

## Installation

The required packages are already installed:
- `node-pty`: Creates pseudo terminals
- `socket.io`: WebSocket communication

## How It Works

### Backend (Node.js)

The terminal handler creates a pseudo shell process and manages Socket.io events:

**Socket.io Events:**

#### Client → Server
- `terminal:create(callback)` - Create a new pseudo terminal
- `terminal:input(data)` - Send keyboard input to terminal
  - `data.terminalId` - Terminal ID
  - `data.input` - Input string (e.g., "ls\n")
- `terminal:resize(data)` - Resize terminal dimensions
  - `data.terminalId` - Terminal ID
  - `data.cols` - Column count
  - `data.rows` - Row count
- `terminal:close(data)` - Close and cleanup terminal
  - `data.terminalId` - Terminal ID

#### Server → Client
- `terminal:data` - Terminal output
  - `data.terminalId` - Terminal ID
  - `data.data` - Output string
- `terminal:error` - Error occurred
  - `data.error` - Error message
- `terminal:resized` - Terminal resized successfully
- `terminal:closed` - Terminal closed
- `terminal:exit` - Terminal process exited

### Frontend (Browser)

The HTML client provides a web-based terminal interface using xterm.js:

```html
<!-- Open terminal-client.html in browser -->
http://localhost:5000/terminal-client.html
```

## Usage

### Starting the Backend

```bash
npm run dev
# or
node index.js
```

The terminal socket listener will start automatically on the Socket.io server.

### Connecting from Browser

1. Open `terminal-client.html` in your browser
2. Click **"Connect"** button
3. A pseudo terminal will be created
4. Type commands and press Enter
5. Click **"Disconnect"** to close

### Example Commands

```bash
# List files
ls
# or on Windows
dir

# Check Node version
node --version

# Run npm commands
npm list

# Check running processes
npm ls

# Navigate directories
cd src/

# Create files
echo "hello" > test.txt
```

## Integration with Express

If you want to serve the terminal client as a static file:

```javascript
// In index.js
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.get('/terminal', (req, res) => {
    res.sendFile(path.join(__dirname, 'terminal-client.html'));
});

// Or serve entire directory
app.use('/terminal', express.static(path.join(__dirname, './terminal')));
```

## Advanced Usage

### Custom Terminal Configuration

Edit `terminal/terminal.handler.js` to customize:

```javascript
// Change shell
const shell = os.platform() === 'win32' ? 'cmd.exe' : 'zsh';

// Change dimensions
const term = pty.spawn(shell, [], {
    cols: 100,  // columns
    rows: 40,   // rows
    cwd: '/custom/path',  // working directory
    env: {  // custom environment variables
        NODE_ENV: 'production',
        ...process.env
    }
});
```

### Client-Side Customization

Edit `terminal-client.html` to customize xterm theme:

```javascript
const term = new Terminal({
    theme: {
        background: '#000000',
        foreground: '#00ff00',
        cursor: '#00ff00'
    },
    fontSize: 16,
    fontFamily: "'Monaco', monospace"
});
```

## Security Considerations

⚠️ **Important**: This terminal has full shell access. Use with caution:

1. **Disable in Production**: Remove terminal handler in production
2. **Authentication**: Add Socket.io authentication middleware
3. **Rate Limiting**: Implement rate limiting on socket events
4. **Command Restrictions**: Validate/whitelist allowed commands

### Example Security Middleware

```javascript
export function setupTerminalSocket(io) {
  // Add authentication middleware
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token || !validateToken(token)) {
      return next(new Error('Authentication failed'));
    }
    next();
  });

  // ... rest of handler code
}
```

## Troubleshooting

### Terminal not connecting
- Check if backend is running on correct port
- Verify Socket.io CORS settings in `index.js`
- Check browser console for errors

### Commands not working
- Ensure terminal has write permission
- Try simple commands first (e.g., `echo "test"`)
- Check terminal is properly resized

### Performance issues
- Reduce terminal emit frequency for large outputs
- Limit terminal buffer size
- Close unused terminals

## Performance Notes

- Each terminal is a separate process consuming ~10-20MB memory
- Limit concurrent terminals to avoid resource exhaustion
- Implement terminal timeout for inactive connections (already implemented in `index.js`)

## File Structure

```
backend/
├── terminal/
│   └── terminal.handler.js      # Terminal socket handler
├── terminal-client.html          # Browser client UI
├── index.js                       # Main server (updated with terminal setup)
└── package.json
```

## References

- [node-pty Documentation](https://github.com/microsoft/node-pty)
- [Socket.io Documentation](https://socket.io/docs/)
- [XTerm.js Documentation](https://xtermjs.org/)
