import {Router} from 'express';
import {requireAdmin} from '../middleware/adminAuth';
import {getHanukkahFinance} from '../services/hanukkahFinanceService';
const read = async (_req: any, res: any) => {
    res.set('Cache-Control', 'no-store');
    try {res.json(await getHanukkahFinance());}
    catch {res.status(503).json({message: 'הגדרות התרומה של חנוכה אינן זמינות כרגע'});}
};
export const hanukkahFinanceRoutes = Router();
hanukkahFinanceRoutes.get('/settings', read);
export const hanukkahFinanceAdminRoutes = Router();
hanukkahFinanceAdminRoutes.use(requireAdmin);
hanukkahFinanceAdminRoutes.get('/', read); // Read-only foundation in this phase. No Admin mutation endpoint.
