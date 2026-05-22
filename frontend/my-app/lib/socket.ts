import io, { Socket } from "socket.io-client";

let socket: Socket | null = null;

export const getSocket = (): Socket => {
  if (!socket) {
    const url = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace("/api", "");
    console.log("Connecting to socket at:", url);
    socket = io(url, {
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5,
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => {
      console.log("Socket connected:", socket?.id);
    });

    socket.on("connect_error", (error) => {
      console.error("Socket connection error:", error);
    });

    socket.on("disconnect", (reason) => {
      console.log("Socket disconnected:", reason);
    });

    // Terminal event handlers
    socket.on("terminal:error", (data) => {
      console.error("[Terminal Error]", data);
    });

    socket.on("terminal:exit", (data) => {
      console.warn("[Terminal Exit]", data);
    });

    socket.on("terminal:resized", (data) => {
      console.log("[Terminal Resized]", data);
    });

    socket.on("terminal:closed", (data) => {
      console.log("[Terminal Closed]", data);
    });
  }
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
