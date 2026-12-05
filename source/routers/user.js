import {Router, urlencoded} from 'express';
import {
  show, createPost,
  addFriend, removeFriend,
  listFriends, me,
  acceptFriendRequest,
  updateAvatar
} from '../controllers/userController.js';

const userRouter = Router();

userRouter.use((req, res, next) => {
  if (req.user == undefined) return res.redirect('/auth/login');
  else next();
})
userRouter.get('/me', me);
userRouter.get('/friends', listFriends);
userRouter.post('/uploadAvatar', updateAvatar)

userRouter.get('/:id', show);
userRouter.post('/:id/post', createPost);
userRouter.post('/:id/accept',   acceptFriendRequest);
userRouter.post('/:id/friend',   addFriend);
userRouter.post('/:id/unfriend', removeFriend);

export default userRouter;