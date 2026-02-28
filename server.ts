import express from 'express';
import { createServer as createViteServer } from 'vite';
import mongoose from 'mongoose';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { createServer } from 'http';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import authRoutes from './server/routes/authRoutes';
import productRoutes from './server/routes/productRoutes';
import orderRoutes from './server/routes/orderRoutes';
import notificationRoutes from './server/routes/notificationRoutes';
import subscriberRoutes from './server/routes/subscriberRoutes';
import paymentRoutes from './server/routes/paymentRoutes';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: '*', // In production, set this to the client URL
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
  });

  const PORT = 3000;

  // Middleware
  app.use(cors({
    origin: true,
    credentials: true,
  }));
  
  // Exclude Stripe webhook from global JSON parsing
  app.use((req, res, next) => {
    if (req.originalUrl === '/api/payment/webhook') {
      next();
    } else {
      express.json()(req, res, next);
    }
  });
  
  app.use(cookieParser());

  // Database Connection
  const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/aura_fashion';
  try {
    // Check if we have a real MongoDB URI or if we need to mock/warn
    if (!process.env.MONGODB_URI) {
        console.warn('⚠️ MONGODB_URI not found in env. Using local fallback which might fail in cloud environment.');
    }
    
    // Set strictQuery to false to prepare for Mongoose 7
    mongoose.set('strictQuery', false);
    
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
    });
    console.log('✅ MongoDB Connected');
  } catch (error: any) {
    // Only log the message, not the full stack trace, to avoid scaring the user
    console.error('❌ MongoDB Connection Failed:', error.message);
    console.log('⚠️ Running in Offline Mode (Mock Data will be used)');
  }

  // Socket.io
  io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join_room', (room) => {
      socket.join(room);
      console.log(`User ${socket.id} joined room: ${room}`);
    });

    socket.on('disconnect', () => {
      console.log('User disconnected:', socket.id);
    });
  });

  // Make io accessible in routes
  app.set('io', io);

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/subscribers', subscriberRoutes);
  app.use('/api/payment', paymentRoutes);

  app.get('/api/health', (req, res) => {
    res.json({ 
      status: 'ok', 
      message: 'Aura Fashion API is running',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      mode: process.env.NODE_ENV || 'development'
    });
  });

  // Vite Middleware (for development)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Production static file serving
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
}

startServer();
