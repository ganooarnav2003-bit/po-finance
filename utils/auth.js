const bcrypt = require('bcryptjs');
const db = require('../db/db');

function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10);
}

function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash);
}

function userCount() {
  return db.prepare('SELECT COUNT(*) as c FROM users').get().c;
}

function findUserByUsername(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

function findUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

function createUser(username, plainPassword) {
  const password_hash = hashPassword(plainPassword);
  const info = db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, password_hash);
  return info.lastInsertRowid;
}

module.exports = { hashPassword, verifyPassword, userCount, findUserByUsername, findUserById, createUser };
