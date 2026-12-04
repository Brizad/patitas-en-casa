"""RN-09 (#558): deja un animal listo para publicarse, como lo haría el veterinario por la API
(una nota en la ficha, vacunas, esterilización y el concepto «apto»)."""
from app.dominio.modelos import Rol
from app.usuarios.servicio import ServicioUsuarios

VET_RN09 = "vet-rn09@refugio.co"
CLAVE_RN09 = "Clave-de-prueba-rn09-2026"  # falsa, solo para pruebas


def dejar_apto(c, animal_id: int) -> None:
    if c.app.state.usuarios.buscar_por_correo(VET_RN09) is None:
        ServicioUsuarios(c.app.state.usuarios).registrar(VET_RN09, "Vet RN-09", Rol.VETERINARIO,
                                                         CLAVE_RN09)
    token = c.post("/auth/token", data={"username": VET_RN09, "password": CLAVE_RN09}).json()
    vet = {"Authorization": f"Bearer {token['access_token']}"}
    c.post(f"/refugio/animales/{animal_id}/historial", headers=vet,
           json={"tipo": "observacion", "texto": "Revisión para la adopción"})
    r = c.put(f"/refugio/animales/{animal_id}/requisitos-salud", headers=vet,
              json={"vacunado": True, "esterilizado": True, "concepto": "apto"})
    assert r.status_code == 200, r.text
