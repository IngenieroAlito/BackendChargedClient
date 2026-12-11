CREATE TABLE IF NOT EXISTS Usuario (
  ID_Usuario         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  Nombre_usuario     VARCHAR(30)  NOT NULL UNIQUE,
  Correo_usuario     VARCHAR(100) NOT NULL UNIQUE,
  Contraseña_usuario VARCHAR(255) NOT NULL,           
  Rol_usuario        VARCHAR(13)  NOT NULL DEFAULT 'Usuario'
                     CHECK (Rol_usuario IN ('Usuario', 'Administrador')),
  Fecha_creacion     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS Modulo (
  ID_modulo        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  Nombre_modulo    VARCHAR(50) NOT NULL UNIQUE,
  Categoria_modulo VARCHAR(30) NOT NULL
);
CREATE TABLE IF NOT EXISTS Configuracion (
  ID_configuracion             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  Nombre_configuracion         VARCHAR(50) NOT NULL,
  Configuracion_fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT now(),
  ID_CF_usuario                INT NOT NULL
    REFERENCES usuario(ID_Usuario) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE TABLE IF NOT EXISTS Detalle_configuracion (
  ID_CF_configuracion      INT NOT NULL
    REFERENCES configuracion(ID_configuracion) ON DELETE CASCADE ON UPDATE RESTRICT,
  ID_Detalle_configuracion INT NOT NULL,
  Estado                   BOOLEAN NOT NULL,
  Asignar_tecla            VARCHAR(15),
  Parametros_json          JSONB,
  ID_CF_modulo             INT NOT NULL REFERENCES modulo(ID_modulo) ON UPDATE RESTRICT,
  PRIMARY KEY (ID_CF_configuracion, ID_Detalle_configuracion)
);
CREATE TABLE IF NOT EXISTS Registro (
  ID_registro       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  Accion_a_realizar VARCHAR(50) NOT NULL,
  Descripcion       VARCHAR(255),
  Fecha_hora        TIMESTAMPTZ NOT NULL DEFAULT now(),
  ID_CF_usuario     INT NOT NULL
    REFERENCES usuario(ID_Usuario) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX IF NOT EXISTS IDx_Registro_fecha ON registro (Fecha_hora DESC);
CREATE TABLE IF NOT EXISTS Addon (
  ID_addon            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  Nombre_addon        VARCHAR(50)  NOT NULL,
  Version_addon       VARCHAR(20)  NOT NULL,
  Alojamiento_addon   VARCHAR(255) NOT NULL,
  ID_CF_configuracion INT NOT NULL
    REFERENCES Configuracion(ID_configuracion) ON DELETE CASCADE ON UPDATE RESTRICT
);