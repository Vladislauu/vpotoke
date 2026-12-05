// index.js
import express from 'express';
import multer from 'multer';
import fs from 'fs';
import { createServer } from 'node:http';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import mainRouter from './source/routers/main.js';
import { connectToDB } from './source/models/index.js';
import { loadCurrentUser } from './source/middleware/authMiddleware.js';
import { initSocket } from './source/socket/index.js';

const app = express();
const port = 8080;

app.enable('async');
app.set('view engine', 'ejs');
app.set('views', './source/views');
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use('/static', express.static('public'));
app.use(loadCurrentUser);
app.use((req, res, next) => {
  res.locals.user = req.user
    ? {
        user_id: req.user.user_id,
        nickname: req.user.nickname,
        avatar_path: req.user.avatar_path,
        status: req.user.status
      }
    : null;
  next();
});

const storageConfig = multer.diskStorage(
  {
    destination: (req, file, cb) => {
      cb(null, 'public/uploads');
    },
    filename: (req, file, cb) => {
      cb(null, req.user.user_id+file.originalname);
    }
  }
)

const fileFilter = (req, file, cb) => {
  if (file.mimetype === "image/png" ||
  file.mimetype === "image/jpg" ||
  file.mimetype === "image/jpeg") cb(null, true);
  else cb(null, false);
}

app.use(multer({storage:storageConfig, fileFilter:fileFilter}).single("filedata"));


app.use('/', mainRouter);


const httpServer = createServer(app);
initSocket(httpServer);

// ─── Запуск ───
(async () => {
  await connectToDB();
  httpServer.listen(port, () => {
    console.log(`Сервер запущен на http://localhost:${port}`);
  });
})();