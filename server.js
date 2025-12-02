const express = require('express');
const app = express();
const http = require('http');
const server = http.createServer(app);
const { Server } = require("socket.io");

// CRITICAL: Ensure the server can serve all static files (HTML, CSS, JS) from the current folder.
app.use(express.static(__dirname));

// Optional: Add a root route to redirect to the host page
app.get('/', (req, res) => {
    res.sendFile(__dirname + '/index.html');
});

// Socket.IO server setup
const io = new Server(server); 

// Start listening on a port
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server is running and listening on http://localhost:${PORT}`);
});

// --- Your Signaling Logic ---
let hostId = null;
let viewers = new Set();
// Assuming 'io' is initialized elsewhere (e.g., const io = require('socket.io')(server);)

io.on("connection", socket => {
  console.log("New user: " + socket.id);

  socket.on("host-join", () => {
    // Only the first one to join becomes the host
    if (!hostId) {
      hostId = socket.id;
      console.log("Host connected: " + hostId);
    } else {
      console.log("Ignoring secondary host join attempt from: " + socket.id);
      return;
    }
  });

  socket.on("viewer-join", viewerId => {
    // Viewer ID should be socket.id
    viewers.add(socket.id); 
    console.log("Viewer joined: " + socket.id);

    // Tell viewer who the host is (required for targeting offers/ICE)
    if(hostId) {
      io.to(socket.id).emit("host-info", { hostId });
      // Tell host a viewer has joined
      io.to(hostId).emit("viewer-join", socket.id);
    }
    io.emit("viewer-count", viewers.size);
  });

  // Host sends offer to a specific viewer
  socket.on("offer", data => {
    io.to(data.target).emit("offer", { sdp: data.sdp, hostId: socket.id });
  });

  // Viewer sends answer back to host
  socket.on("answer", data => {
    io.to(data.target).emit("answer", { sdp: data.sdp, viewerId: socket.id });
  });

  // ICE candidates: 'senderId' is correct for identification
  socket.on("ice-candidate", data => {
    // Target is either host or a viewer
    io.to(data.target).emit("ice-candidate", { candidate: data.candidate, senderId: socket.id });
  });

  socket.on("chat-message", msg => { 
    // Include sender ID/info for viewer/host distinction on the client side
    const sender = (socket.id === hostId) ? "Host" : "Viewer";
    io.emit("chat-message", { sender: sender, message: msg });
  });

  socket.on("disconnect", () => {
    console.log("User disconnected: " + socket.id);
    viewers.delete(socket.id);
    
    // Clear hostId if the host disconnects
    if (socket.id === hostId) {
      console.log("Host disconnected, resetting hostId.");
      hostId = null;
    }

    io.emit("viewer-count", viewers.size);
  });
});