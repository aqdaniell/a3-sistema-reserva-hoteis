const { Router } = require('express');
const healthRoutes = require('./healthRoutes');
const quartoRoutes = require('./quartoRoutes');
const clienteRoutes = require('./clienteRoutes');
const reservaRoutes = require('./reservaRoutes');
const pagamentoRoutes = require('./pagamentoRoutes');

const router = Router();

router.use('/', healthRoutes);
router.use('/quartos', quartoRoutes);
router.use('/clientes', clienteRoutes);
router.use('/reservas', reservaRoutes);
router.use('/pagamentos', pagamentoRoutes);

module.exports = router;
