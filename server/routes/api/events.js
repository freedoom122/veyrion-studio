'use strict';
const express = require('express');
const { getDb } = require('../../config/database');
const { requireAdminSession, requirePasswordChanged, requireSameOrigin } = require('../../middleware/adminSession');
const { EventError, eventStore, projectPublic } = require('../../services/siteEvents');

const router = express.Router();
const adminRouter = express.Router();
const run = fn => (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    fn(eventStore(getDb()), req, res);
  } catch (error) {
    if (error instanceof EventError) return res.status(error.status).json({ success: false, error: { message: error.message } });
    return next(error);
  }
};

router.get('/', run((store, _req, res) => res.json({ success: true, data: projectPublic(store.list()) })));
adminRouter.use(requireSameOrigin, requireAdminSession, requirePasswordChanged);
adminRouter.get('/', run((store, _req, res) => res.json({ success: true, data: store.list() })));
adminRouter.post('/', run((store, req, res) => res.status(201).json({ success: true, data: store.put(null, req.body) })));
adminRouter.put('/:id', run((store, req, res) => res.json({ success: true, data: store.put(req.params.id, req.body) })));
adminRouter.delete('/:id', run((store, req, res) => {
  store.remove(req.params.id);
  res.json({ success: true, data: { removed: true } });
}));

module.exports = { router, adminRouter };
