const { Router } = require('express');
const pagamentoController = require('../controllers/pagamentoController');

const router = Router();

router.get('/', pagamentoController.listar);
router.get('/:id', pagamentoController.buscarPorId);
router.post('/', pagamentoController.criar);
router.put('/:id', pagamentoController.atualizar);
router.delete('/:id', pagamentoController.excluir);

module.exports = router;
