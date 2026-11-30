const { Router } = require('express');
const healthRoutes = require('./healthRoutes');
const quartoRoutes = require('./quartoRoutes');
const clienteRoutes = require('./clienteRoutes');

const router = Router();

router.use('/', healthRoutes);
router.use('/quartos', quartoRoutes);
router.use('/clientes', clienteRoutes);

module.exports = router;
