// source/controllers/userController.js
import { Op } from 'sequelize';
import { User, Post, Friendship } from '../models/index.js';
import { unlinkSync } from 'node:fs';

// GET /user/:id — страница пользователя
export async function show(req, res, next) {
  try {
    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) return res.status(400).send('Некорректный id');

    const profileOwner = await User.findByPk(userId, {
      attributes: ['user_id', 'nickname', 'avatar_path', 'status']
    });
    if (!profileOwner) return res.redirect('/user/friends');

    const posts = await Post.findAll({
      where: { user_id: userId },
      include: [{
        model: User,
        as: 'user',
        attributes: ['user_id', 'nickname', 'avatar_path']
      }],
      order: [['created', 'DESC']],
      limit: 50
    });
    
    const isSelf = req.user && req.user.user_id === userId;

    let isFriend = false;
    if (req.user && !isSelf) {
      const f = await Friendship.findOne({
        where: {
          [Op.or]: [
            { first_id: req.user.user_id, second_id: userId },
            { first_id: userId, second_id: req.user.user_id }
          ]
        }
      });
      isFriend = !!f;
    }

    let profileUser = req.user;

    res.render('user', {profileUser, profileOwner, posts, isFriend, isSelf });
  } catch (err) {
    next(err);
  }
}

export async function createPost(req, res, next) {
  try {
    if (!req.user) return res.redirect('/auth/login');

    const userId = parseInt(req.params.id, 10);
    if (isNaN(userId)) return res.status(400).send('Некорректный id');

    // Создавать посты можно только от своего имени
    if (userId !== req.user.user_id) {
      return res.status(403).send('Можно публиковать только на своей странице');
    }

    const text = (req.body.text || '').trim();
    if (!text) return res.redirect(`/user/${userId}`);

    await Post.create({
      user_id: req.user.user_id,
      created: new Date(),
      text
    });

    res.redirect(`/user/${userId}`);
  } catch (err) {
    next(err);
  }
}

// POST /user/:id/friend — добавить в друзья
export async function addFriend(req, res, next) {
  try {
    if (!req.user) return res.redirect('/auth/login');

    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) return res.status(400).send('Некорректный id');
    if (req.user.user_id === targetId) return res.redirect(`/user/${targetId}`);

    const target = await User.findByPk(targetId);
    if (!target) return res.status(404).send('Пользователь не найден');

    const existing = await Friendship.findOne({
      where: {
        [Op.or]: [
          { first_id: req.user.user_id, second_id: targetId },
          { first_id: targetId, second_id: req.user.user_id }
        ]
      }
    });

    if (!existing) {
      await Friendship.create({ first_id: req.user.user_id, second_id: targetId, accepted: false });
    }

    res.redirect(`/user/${targetId}`);
  } catch (err) {
    next(err);
  }
}

// POST /user/:id/unfriend — удалить из друзей
export async function removeFriend(req, res, next) {
  try {
    if (!req.user) return res.redirect('/auth/login');

    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) return res.status(400).send('Некорректный id');
    if (req.user.user_id === targetId) return res.redirect(`/user/${targetId}`);

    const a = Math.min(req.user.user_id, targetId);
    const b = Math.max(req.user.user_id, targetId);

    await Friendship.destroy({
      where: { first_id: a, second_id: b }
    });

    // Возврат туда, откуда пришёл запрос, если это безопасный локальный путь
    const back = req.body.redirect_to;
    if (typeof back === 'string' && back.startsWith('/')) {
      return res.redirect(back);
    }

    // По умолчанию — на страницу бывшего друга
    res.redirect(`/user/${targetId}`);
  } catch (err) {
    next(err);
  }
}

// GET /user/me — редирект на свою страницу
export function me(req, res) {
  if (!req.user) return res.redirect('/auth/login');
  res.redirect(`/user/${req.user.user_id}`);
}

export async function acceptFriendRequest(req, res, next)
{
  try {
    if (!req.user) return res.redirect('/auth/login');

    const me = req.user.user_id;
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) return res.status(400).send('Некорректный id');
    if (req.user.user_id === targetId) return res.redirect(`/user/${targetId}`);

    const friendRequest = await Friendship.findOne({
      where: {
        [Op.and]: [{first_id: targetId}, {second_id: me}]
      },
      attributes: ['first_id']
    });
    
    if (friendRequest.length === 0) return res.redirect(`/user/${targetId}`);

    Friendship.update(
      {
        accepted: true
      },
      {
        where: 
        {
          [Op.and]: [{first_id: targetId}, {second_id: me}]
        }
      }
    )
        
    res.redirect('/user/friends')
  } catch (err) {
    next(err);
  }
}

export async function listFriends(req, res, next) {
  try {
    if (!req.user) return res.redirect('/auth/login');

    const me = req.user.user_id;

    const links = await Friendship.findAll({
      where: {
        [Op.and]: [{accepted: true},  {[Op.or]: [{ first_id: me }, { second_id: me }]}]
      },
      attributes: ['first_id', 'second_id']
    });

    const request_links = await Friendship.findAll({
      where: {
        [Op.and]: [{accepted: false},  { second_id: me }]
      },
      attributes: ['first_id'],
    });

    const requestIds = request_links.map(f => f.first_id);

    const friendIds = [
      ...new Set(
        links.map(l => l.first_id === me ? l.second_id : l.first_id)
      )
    ];

    const friends = friendIds.length === 0
      ? []
      : await User.findAll({
          where: { user_id: { [Op.in]: friendIds } },
          attributes: ['user_id', 'nickname', 'avatar_path', 'status'],
          order: [['nickname', 'ASC']]
        });
        
    const requests = requestIds === 0
    ? []
    : await User.findAll({
          where: { user_id: { [Op.in]: requestIds } },
          attributes: ['user_id', 'nickname', 'avatar_path', 'status'],
          order: [['nickname', 'ASC']]
        });


    let profileUser = req.user;
    res.render('friends', {profileUser, friends, requests });
  } catch (err) {
    next(err);
  }
}

export async function updateAvatar(req, res, next) {
  let filedata = req.file;
  if (!filedata) return res.redirect('/user/me');
  
  let avatarPath = '/uploads/'+filedata.filename;

  try
  {
    let oldPath = (await User.findByPk(req.user.user_id , {
      attributes: ['avatar_path']
    })).avatar_path.trim();
    if (oldPath) unlinkSync('./public'+oldPath);
  }
  catch(err) 
  {
    console.log("file not found")
  }

  User.update(
      {
        avatar_path:avatarPath
      },
      {
        where:
        {
          user_id:req.user.user_id
        }
      }
    )
  return res.redirect('/user/me');
}