const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const oracledb = require('oracledb');
const auth     = require('../middleware/auth');
const rateLimiter = require('../utils/rateLimiter');
const { getConnection } = require('../db/oracle');
const { isValidEmail, sanitizeClientMessage } = require('../utils/validators');

const router = express.Router();

// ── POST /api/auth/register ─────────────────────────────────
router.post('/register', rateLimiter, async (req, res) => {
  const { fullName, email, password } = req.body || {};

  if (typeof fullName !== 'string' || typeof email !== 'string' || typeof password !== 'string' ||
      !fullName.trim() || !email.trim() || !password) {
    return res.status(400).json({ success: false, message: 'All fields are required' });
  }
  const cleanName  = fullName.trim();
  const cleanEmail = email.toLowerCase().trim();

  if (cleanName.length < 2 || cleanName.length > 100) {
    return res.status(400).json({ success: false, message: 'Full name must be between 2 and 100 characters' });
  }
  if (!isValidEmail(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
  }
  if (password.length < 6 || password.length > 128) {
    return res.status(400).json({ success: false, message: 'Password must be between 6 and 128 characters' });
  }

  let conn;
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    conn = await getConnection();

    const result = await conn.execute(
      `BEGIN PKG_AUTH.register_user(
         p_full_name     => :fullName,
         p_email         => :email,
         p_password_hash => :hash,
         p_user_id       => :userId,
         p_status        => :status,
         p_message       => :message
       ); END;`,
      {
        fullName: cleanName,
        email:    cleanEmail,
        hash:     passwordHash,
        userId:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        status:   { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 20 },
        message:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
      }
    );

    const { userId, status, message } = result.outBinds;

    if (status !== 'SUCCESS') {
      return res.status(400).json({
        success: false,
        message: sanitizeClientMessage(message, 'Registration failed'),
      });
    }

    const token = jwt.sign(
      { userId, fullName: cleanName },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
    );

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      user: { userId, fullName: cleanName, email: cleanEmail },
    });

  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'Server error during registration' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── POST /api/auth/login ────────────────────────────────────
router.post('/login', rateLimiter, async (req, res) => {
  const { email, password } = req.body || {};

  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return res.status(400).json({ success: false, message: 'Email and password required' });
  }
  const cleanEmail = email.toLowerCase().trim();
  if (!isValidEmail(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
  }

  let conn;
  try {
    conn = await getConnection();

    const result = await conn.execute(
      `BEGIN PKG_AUTH.login_user(
         p_email         => :email,
         p_user_id       => :userId,
         p_full_name     => :fullName,
         p_password_hash => :hash,
         p_status        => :status,
         p_message       => :message
       ); END;`,
      {
        email:    cleanEmail,
        userId:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        fullName: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 100 },
        hash:     { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 255 },
        status:   { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 20 },
        message:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
      }
    );

    const { userId, fullName, hash, status, message } = result.outBinds;

    if (status !== 'SUCCESS') {
      return res.status(401).json({
        success: false,
        message: sanitizeClientMessage(message, 'Invalid credentials'),
      });
    }

    const isMatch = await bcrypt.compare(password, hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid password' });
    }

    // Await last login update before closing the connection
    try {
      await conn.execute(
        `BEGIN PKG_AUTH.update_last_login(p_user_id => :uid); END;`,
        { uid: userId }
      );
    } catch (loginErr) {
      console.error('Update last login error:', loginErr);
    }

    const token = jwt.sign(
      { userId, fullName },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
    );

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: { userId, fullName, email: cleanEmail },
    });

  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'Server error during login' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/auth/profile ───────────────────────────────────
router.get('/profile', auth, async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_AUTH.get_user_profile(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const cursor = result.outBinds.cur;
    let rows = [];
    if (cursor) {
      try {
        rows = await cursor.getRows();
      } finally {
        await cursor.close();
      }
    }

    if (!rows.length) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true, user: rows[0] });
  } catch (err) {
    console.error('Profile error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch profile' });
  } finally {
    if (conn) await conn.close();
  }
});

module.exports = router;
