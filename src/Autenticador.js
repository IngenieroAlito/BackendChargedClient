import jwt from 'jsonwebtoken';
import { q, U } from './BD.js';
export const FirmarToken = (u) => jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '8h' });
export async function UsuarioDesdeToken(token) {
  let id;
  try {
    ({ id } = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }));
  } catch {
    return null;
  }
  const { rows } = await q(`SELECT ${U} FROM usuario WHERE id_usuario = $1`, [id]);
  return rows[0] || null;
}
export async function Autenticar(req, res, next) {
  try {
    const encabezado = req.headers.authorization || '';
    const usuario = await UsuarioDesdeToken(encabezado.replace(/^Bearer\s+/i, ''));
    if (!usuario) return res.status(401).json({ error: 'Sesión inválida o vencida' });
    req.user = usuario;
    next();
  } catch (error) {
    next(error);
  }
}
export const ExigirAdministrador = (req, res, next) =>
  req.user.rol === 'Administrador' ? next() : res.status(403).json({ error: 'Requiere rol Administrador' });