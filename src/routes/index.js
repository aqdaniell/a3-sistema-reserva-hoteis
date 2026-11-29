const { Router } = require('express');
const healthRoutes = require('./healthRoutes');
const quartoRoutes = require('./quartoRoutes');

const pagamentoRoutes = require('./pagamentoRoutes');
const router = Router();

router.use('/', healthRoutes);
router.use('/quartos', quartoRoutes);

router.use('/pagamentos', pagamentoRoutes);
module.exports = router;
