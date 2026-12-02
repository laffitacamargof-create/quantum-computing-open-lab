---
title: QuOLab Nexus Quantum Motor
emoji: ⚛
colorFrom: blue
colorTo: cyan
sdk: docker
app_port: 7860
pinned: true
short_description: Motor Qiskit + Cirq + QuTiP + PennyLane para QuOLab Nexus
---

# ⚛ QuOLab Nexus Quantum Motor

Motor de ejecución cuántica para [QuOLab Nexus — Quantum Computing Open Lab](https://laffitacamargof-create.github.io/quantum-computing-open-lab)

Creado por **Franci Laffita Camargo** — Estudiante de Física Nuclear, Cuba.

## Librerías incluidas

| Librería | Versión | Uso |
|---|---|---|
| Qiskit | 1.0.2 | Circuitos cuánticos |
| Qiskit-Aer | 0.13.3 | Simulador con shots reales |
| Cirq | 1.3.0 | Circuitos Google-style |
| PennyLane | 0.36.0 | Quantum ML |
| QuTiP | 4.7.5 | Sistemas cuánticos abiertos |
| NumPy/SciPy | latest | Matemáticas |
| Matplotlib | latest | Gráficas |

## Seguridad y configuración

El servicio requiere estas variables privadas en el entorno del servidor:

- `SUPABASE_URL`: URL del proyecto Supabase QCOL2.
- `SUPABASE_PUBLISHABLE_KEY` o `SUPABASE_ANON_KEY`: clave pública del proyecto (no es una service-role key).

Los endpoints `/run` y `/run/predict` exigen `Authorization: Bearer <access_token>` de un usuario Supabase autenticado y activo. El runtime valida el token contra Supabase Auth y comprueba `nexus_user_profiles.account_status = active` antes de ejecutar. Las sesiones anónimas se rechazan. El límite local es 30 ejecuciones por usuario/minuto; el gateway MCP mantiene además sus propios límites.

Los endpoints `/health` y `/health/predict` solo informan del estado del sandbox y no ejecutan código.

## API para el ecosistema QuOLab Nexus

**Ejecutar código Python/Qiskit:**
```
POST /run/predict
Content-Type: application/json
{"data": ["from qiskit import QuantumCircuit\nqc = QuantumCircuit(2)\nqc.h(0)\nprint(qc.draw())"]}
```

**Health check:**
```
POST /health/predict
{"data": [""]}
```

**Respuesta:**
```json
{
  "data": [{
    "success": true,
    "output": "     ┌───┐\nq_0: ┤ H ├\n     └───┘",
    "bloch": {"probabilities": {"0": 0.5, "1": 0.5}},
    "time": 0.12,
    "libs": {"qiskit": "1.0.2", "qiskit-aer": "ok", "cirq": "1.3.0"}
  }]
}
```
