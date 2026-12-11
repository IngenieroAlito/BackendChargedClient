import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q, pool, U } from './BD.js';
import { FirmarToken as sign, Autenticar as auth, ExigirAdministrador as admin } from './Autenticador.js';
import { AccionRegistro } from './Log.js';
const r = Router();
const Fallo = (codigo, mensaje) => Object.assign(new Error(mensaje), { status: codigo });
const TraducirErrorBD = (e) => {
  if (e.code === '23505') return Fallo(409, 'Ya existe un registro con esos datos');
  if (e.code === '23503') return Fallo(409, 'La operación usa datos que no existen o que están en uso');
  return e;
};
const h = (funcion) => (req, res, next) => funcion(req, res, next).catch((e) => next(TraducirErrorBD(e)));
const Exige = (condicion, mensaje) => { if (!condicion) throw Fallo(400, mensaje); };
const IDParametro = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw Fallo(404, 'No encontrado');
  return n;
};
const ROLES = ['Usuario', 'Administrador'];
async function EnTransaccion(funcion) {
  const cliente = await pool.connect();
  let fallido = false;
  try {
    await cliente.query('BEGIN');
    const resultado = await funcion(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (e) {
    fallido = true;
    try { await cliente.query('ROLLBACK'); } catch {}
    throw e;
  } finally {
    cliente.release(fallido);
  }
}
function ValidarUsuario(b, exigeContraseña = true) {
  Exige(/^[\w.-]{3,30}$/.test(b.nombre || ''), 'El usuario debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo');
  Exige(typeof b.correo === 'string' && b.correo.length <= 100 && /^\S+@\S+\.\S+$/.test(b.correo), 'El correo no es válido');
  if (exigeContraseña || b.contraseña)
    Exige(typeof b.contraseña === 'string' && b.contraseña.length >= 8 && b.contraseña.length <= 72, 'La contraseña debe tener entre 8 y 72 caracteres');
}
r.post('/autenticacion/registrarse', h(async (req, res) => {
  ValidarUsuario(req.body);
  const { nombre, correo, contraseña } = req.body;
  const contraseñaCifrada = await bcrypt.hash(contraseña, 10);
  const { rows: [u] } = await q(
    `INSERT INTO usuario (nombre_usuario, correo_usuario, contrasena_usuario) VALUES ($1,$2,$3) RETURNING ${U}`,
    [nombre, correo, contraseñaCifrada]);
  await AccionRegistro(u.id, 'REGISTRO', `Se registró ${u.nombre}`);
  res.status(201).json({ token: sign(u), user: u });
}));
r.post('/autenticacion/iniciarsesion', h(async (req, res) => {
  const { usuario } = req.body;
  const contraseña = req.body.contraseña;
  Exige(typeof usuario === 'string' && typeof contraseña === 'string', 'Ingresá usuario y contraseña');
  const { rows: [fila] } = await q(
    `SELECT ${U}, contrasena_usuario AS "contraseñaCifrada" FROM usuario WHERE nombre_usuario = $1 OR correo_usuario = $1`, [usuario]);
  if (!fila || !(await bcrypt.compare(contraseña, fila.contraseñaCifrada))) {
    if (fila) await AccionRegistro(fila.id, 'LOGIN_FALLIDO', 'Contraseña incorrecta');
    throw Fallo(401, 'Usuario o contraseña incorrectos');
  }
  const { contraseñaCifrada, ...u } = fila;
  await AccionRegistro(u.id, 'LOGIN', `${u.nombre} inició sesión`);
  res.json({ token: sign(u), user: u });
}));
r.get('/autenticacion/yo', auth, (req, res) => res.json(req.user));
const COLUMNAS_MODULO = 'id_modulo AS id, nombre_modulo AS nombre, categoria_modulo AS categoria';
const CATEGORIAS = ['Combate', 'Movimiento', 'Render', 'Utilidad'];
function ValidarModulo(b) {
  Exige(typeof b.nombre === 'string' && b.nombre.trim() && b.nombre.length <= 50, 'El nombre del módulo es obligatorio (máx. 50 caracteres)');
  Exige(CATEGORIAS.includes(b.categoria), 'La categoría debe ser Combate, Movimiento, Render o Utilidad');
}
r.get('/modulos', auth, h(async (_req, res) => {
  res.json((await q(`SELECT ${COLUMNAS_MODULO} FROM modulo ORDER BY categoria_modulo, nombre_modulo`)).rows);
}));
r.post('/modulos', auth, admin, h(async (req, res) => {
  ValidarModulo(req.body);
  const { rows: [m] } = await q(`INSERT INTO modulo (nombre_modulo, categoria_modulo) VALUES ($1,$2) RETURNING ${COLUMNAS_MODULO}`,
    [req.body.nombre.trim(), req.body.categoria.trim()]);
  await AccionRegistro(req.user.id, 'MODULO_CREADO', m.nombre);
  res.status(201).json(m);
}));
r.put('/modulos/:id', auth, admin, h(async (req, res) => {
  ValidarModulo(req.body);
  const { rows: [m] } = await q(`UPDATE modulo SET nombre_modulo=$1, categoria_modulo=$2 WHERE id_modulo=$3 RETURNING ${COLUMNAS_MODULO}`,
    [req.body.nombre.trim(), req.body.categoria.trim(), IDParametro(req.params.id)]);
  if (!m) throw Fallo(404, 'Módulo no encontrado');
  await AccionRegistro(req.user.id, 'MODULO_EDITADO', m.nombre);
  res.json(m);
}));
r.delete('/modulos/:id', auth, admin, h(async (req, res) => {
  const { rows: [m] } = await q('DELETE FROM modulo WHERE id_modulo=$1 RETURNING nombre_modulo AS nombre', [IDParametro(req.params.id)]);
  if (!m) throw Fallo(404, 'Módulo no encontrado');
  await AccionRegistro(req.user.id, 'MODULO_ELIMINADO', m.nombre);
  res.status(204).end();
}));
function ValidarConfiguracion(b) {
  Exige(typeof b.nombre === 'string' && b.nombre.trim() && b.nombre.trim().length <= 50, 'El nombre es obligatorio (máx. 50 caracteres)');
  Exige(Array.isArray(b.detalles) && b.detalles.length <= 200, 'Los detalles deben ser una lista');
  const vistos = new Set();
  return b.detalles.map((d) => {
    Exige(d && typeof d === 'object', 'Detalle inválido');
    const idModulo = Number(d.idModulo);
    Exige(Number.isInteger(idModulo) && !vistos.has(idModulo), 'Módulo inválido o repetido');
    vistos.add(idModulo);
    const tecla = String(d.tecla ?? '').trim();
    Exige(tecla.length <= 15, 'La tecla admite hasta 15 caracteres');
    const p = d.parametros ?? {};
    Exige(p && typeof p === 'object' && !Array.isArray(p), 'Los parámetros deben ser un objeto JSON');
    return { idModulo, estado: !!d.estado, tecla: tecla || null, parametros: JSON.stringify(p) };
  });
}
async function InsertarDetalles(cliente, id, detalles) {
  for (const [i, d] of detalles.entries())
    await cliente.query(
      `INSERT INTO detalle_configuracion (id_cf_configuracion, id_detalle_configuracion, estado, asignar_tecla, parametros_json, id_cf_modulo)
       VALUES ($1,$2,$3,$4,$5,$6)`, [id, i + 1, d.estado, d.tecla, d.parametros, d.idModulo]);
}
r.get('/configs', auth, h(async (req, res) => {
  const { rows } = await q(
    `SELECT c.id_configuracion AS id, c.nombre_configuracion AS nombre, c.configuracion_fecha_creacion AS creada,
            (SELECT count(*)::int FROM detalle_configuracion d WHERE d.id_cf_configuracion = c.id_configuracion AND d.estado) AS activos
     FROM configuracion c WHERE c.id_cf_usuario = $1 ORDER BY c.configuracion_fecha_creacion DESC`, [req.user.id]);
  res.json(rows);
}));
r.get('/configs/:id', auth, h(async (req, res) => {
  const id = IDParametro(req.params.id);
  const { rows: [c] } = await q(
    'SELECT id_configuracion AS id, nombre_configuracion AS nombre FROM configuracion WHERE id_configuracion=$1 AND id_cf_usuario=$2',
    [id, req.user.id]);
  if (!c) throw Fallo(404, 'Configuración no encontrada');
  c.detalles = (await q(
    `SELECT id_cf_modulo AS "idModulo", estado, asignar_tecla AS tecla, parametros_json AS parametros
     FROM detalle_configuracion WHERE id_cf_configuracion=$1 ORDER BY id_detalle_configuracion`, [id])).rows;
  res.json(c);
}));
r.post('/configs', auth, h(async (req, res) => {
  const detalles = ValidarConfiguracion(req.body);
  const c = await EnTransaccion(async (cliente) => {
    const { rows: [fila] } = await cliente.query(
      'INSERT INTO configuracion (nombre_configuracion, id_cf_usuario) VALUES ($1,$2) RETURNING id_configuracion AS id, nombre_configuracion AS nombre',
      [req.body.nombre.trim(), req.user.id]);
    await InsertarDetalles(cliente, fila.id, detalles);
    return fila;
  });
  await AccionRegistro(req.user.id, 'CONFIG_CREADA', c.nombre);
  res.status(201).json(c);
}));
r.put('/configs/:id', auth, h(async (req, res) => {
  const id = IDParametro(req.params.id);
  const detalles = ValidarConfiguracion(req.body);
  const c = await EnTransaccion(async (cliente) => {
    const { rows: [fila] } = await cliente.query(
      'UPDATE configuracion SET nombre_configuracion=$1 WHERE id_configuracion=$2 AND id_cf_usuario=$3 RETURNING id_configuracion AS id, nombre_configuracion AS nombre',
      [req.body.nombre.trim(), id, req.user.id]);
    if (!fila) throw Fallo(404, 'Configuración no encontrada');
    await cliente.query('DELETE FROM detalle_configuracion WHERE id_cf_configuracion=$1', [id]);
    await InsertarDetalles(cliente, id, detalles);
    return fila;
  });
  await AccionRegistro(req.user.id, 'CONFIG_EDITADA', c.nombre);
  res.json(c);
}));
r.delete('/configs/:id', auth, h(async (req, res) => {
  const { rows: [c] } = await q(
    'DELETE FROM configuracion WHERE id_configuracion=$1 AND id_cf_usuario=$2 RETURNING nombre_configuracion AS nombre',
    [IDParametro(req.params.id), req.user.id]);
  if (!c) throw Fallo(404, 'Configuración no encontrada');
  await AccionRegistro(req.user.id, 'CONFIG_ELIMINADA', c.nombre);
  res.status(204).end();
}));
r.get('/usuarios', auth, admin, h(async (_req, res) => {
  res.json((await q(`SELECT ${U} FROM usuario ORDER BY id_usuario`)).rows);
}));
r.post('/usuarios', auth, admin, h(async (req, res) => {
  ValidarUsuario(req.body);
  Exige(ROLES.includes(req.body.rol), 'Rol inválido');
  const contraseñaCifrada = await bcrypt.hash(req.body.contraseña, 10);
  const { rows: [u] } = await q(
    `INSERT INTO usuario (nombre_usuario, correo_usuario, contrasena_usuario, rol_usuario) VALUES ($1,$2,$3,$4) RETURNING ${U}`,
    [req.body.nombre, req.body.correo, contraseñaCifrada, req.body.rol]);
  await AccionRegistro(req.user.id, 'USUARIO_CREADO', `${u.nombre} (${u.rol})`);
  res.status(201).json(u);
}));
r.put('/usuarios/:id', auth, admin, h(async (req, res) => {
  const id = IDParametro(req.params.id);
  ValidarUsuario(req.body, false);
  Exige(ROLES.includes(req.body.rol), 'Rol inválido');
  Exige(!(id === req.user.id && req.body.rol !== req.user.rol), 'No podés cambiar tu propio rol');
  const contraseñaCifrada = req.body.contraseña ? await bcrypt.hash(req.body.contraseña, 10) : null;
  const { rows: [u] } = await q(
    `UPDATE usuario SET nombre_usuario=$1, correo_usuario=$2, rol_usuario=$3,
            contrasena_usuario = COALESCE($4, contrasena_usuario)
     WHERE id_usuario=$5 RETURNING ${U}`, [req.body.nombre, req.body.correo, req.body.rol, contraseñaCifrada, id]);
  if (!u) throw Fallo(404, 'Usuario no encontrado');
  await AccionRegistro(req.user.id, 'USUARIO_EDITADO', u.nombre);
  res.json(u);
}));
r.delete('/usuarios/:id', auth, admin, h(async (req, res) => {
  const id = IDParametro(req.params.id);
  Exige(id !== req.user.id, 'No podés eliminar tu propia cuenta');
  const { rows: [u] } = await q('DELETE FROM usuario WHERE id_usuario=$1 RETURNING nombre_usuario AS nombre', [id]);
  if (!u) throw Fallo(404, 'Usuario no encontrado');
  await AccionRegistro(req.user.id, 'USUARIO_ELIMINADO', u.nombre);
  res.status(204).end();
}));
r.get('/registros', auth, admin, h(async (_req, res) => {
  res.json((await q(
    `SELECT r.id_registro AS id, r.accion_a_realizar AS accion, r.descripcion, r.fecha_hora AS fecha, u.nombre_usuario AS usuario
     FROM registro r JOIN usuario u ON u.id_usuario = r.id_cf_usuario
     ORDER BY r.fecha_hora DESC, r.id_registro DESC LIMIT 100`)).rows);
}));
r.get('/estado', auth, h(async (_req, res) => {
  await q('SELECT 1');
  res.json({ bd: true });
}));
export default r;