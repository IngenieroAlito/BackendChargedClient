import pg from 'pg';
import bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});
pool.on('error', (error) => {
  console.error('Conexión inactiva con la BD perdida:', error.message);
});
export const q = (consulta, parametros) => pool.query(consulta, parametros);
export const U = `id_usuario AS id, nombre_usuario AS nombre, correo_usuario AS correo,
                  rol_usuario AS rol, fecha_creacion AS creado`;
const MODULOS_INICIALES = [
  ['AutoWalk', 'Movimiento'],
  ['AutoEat', 'Utilidad'],
  ['AutoTotem', 'Utilidad'],
  ['FullBright', 'Render'],
  ['Flight', 'Movimiento']
];
export async function IniciarBD() {
  await q(`DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'usuario' AND column_name = 'contrasena_usuario') THEN
      ALTER TABLE usuario RENAME COLUMN contrasena_usuario TO contraseña_usuario;
    END IF;
  END $$;`);
  await q(readFileSync(new URL('../BD.sql', import.meta.url), 'utf8'));
  for (const [nombre, categoria] of MODULOS_INICIALES) {
    const { rowCount } = await q('SELECT 1 FROM modulo WHERE nombre_modulo = $1', [nombre]);
    if (rowCount === 0)
      await q('INSERT INTO modulo (nombre_modulo, categoria_modulo) VALUES ($1,$2)', [nombre, categoria]);
  }
  const { ADMIN_USER, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_USER && ADMIN_EMAIL && ADMIN_PASSWORD) {
    const { rowCount } = await q(
      'SELECT 1 FROM usuario WHERE nombre_usuario = $1 OR correo_usuario = $2', [ADMIN_USER, ADMIN_EMAIL]);
    if (rowCount === 0) {
      const contraseñaCifrada = await bcrypt.hash(ADMIN_PASSWORD, 10);
      await q(`INSERT INTO usuario (nombre_usuario, correo_usuario, contraseña_usuario, rol_usuario)
               VALUES ($1,$2,$3,'Administrador')`, [ADMIN_USER, ADMIN_EMAIL, contraseñaCifrada]);
    }
  }
}