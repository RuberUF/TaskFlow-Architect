# Arquitectura propuesta en AWS

El código de [`infrastructure/terraform`](../infrastructure/terraform) es demostrativo. Está comprobado con `terraform fmt` y `terraform validate`, y **no se ha aplicado**.

```mermaid
flowchart TB
  U["Navegador"] -->|HTTPS| ALB
  subgraph VPC["VPC, dos zonas de disponibilidad"]
    subgraph PUB["Subnets públicas"]
      ALB["Application Load Balancer"]
      NAT["NAT Gateway"]
    end
    subgraph PRIV["Subnets privadas"]
      WEB["Fargate: web"]
      API["Fargate: api"]
      WK["Fargate: worker"]
      RDS[("RDS PostgreSQL")]
    end
  end
  ALB -->|"/*"| WEB
  ALB -->|"/api/*"| API
  API -->|"Service Connect"| WK
  API --> RDS
  WK --> RDS
  PRIV -.->|"salida"| NAT
  NAT -.-> AWS["ECR · Secrets Manager · CloudWatch"]
```

## Cómo se despliega cada servicio

| Servicio | Entrada | Notas |
|---|---|---|
| web | ALB, ruta por defecto | Nginx con el frontend compilado. `VITE_API_URL` vacía porque comparte dominio con la API |
| api | ALB, `/api/*` | Dos tareas. Migra al arrancar; Prisma serializa las migraciones con un bloqueo |
| worker | Solo desde la API | Sin ruta en el ALB. Se resuelve como `http://worker:8000` con Service Connect |

## Seguridad

- Las tareas y RDS están en subnets privadas. Solo el ALB recibe tráfico de Internet.
- Los grupos de seguridad se encadenan: ALB a web y api, api a worker, api y worker a RDS.
- Cada servicio tiene su rol de ejecución, limitado a su repositorio de ECR, su grupo de registros y sus secretos. `ecr:GetAuthorizationToken` requiere `*` porque no admite permisos por recurso.
- No hay rol de tarea: el código no llama a servicios de AWS.
- Terraform crea los secretos vacíos. Sus valores no pasan por variables ni por el estado.

## Procedimiento

1. Configurar un backend remoto cifrado para el estado, y copiar `terraform.tfvars.example` a `terraform.tfvars` con `desired_count` a 0.
2. Revisar `terraform plan` y aplicar.
3. Publicar las tres imágenes en ECR con la etiqueta de `image_tag`.
4. Crear en RDS un usuario para la API y otro para el worker, desde un punto con acceso a la VPC.
5. Cargar `api-database-url`, `worker-database-url`, `jwt-secret` y `worker-token` con `aws secretsmanager put-secret-value`.
6. Subir `desired_count` y volver a aplicar.
7. Apuntar el dominio a `alb_dns_name`.

RDS exige TLS por defecto en versiones recientes de PostgreSQL. Habría que añadir el certificado raíz de RDS a las imágenes y los parámetros `sslmode` y `sslrootcert` a las URL. Este paso no está implementado ni probado.

## Costes

| Recurso | Modelo de cobro |
|---|---|
| NAT Gateway | Por hora y por GB. Suele ser de lo más caro en un entorno pequeño |
| ALB | Por hora y por capacidad consumida |
| Fargate | Por vCPU y memoria mientras corre cada tarea |
| RDS | Por hora de instancia y almacenamiento. Multi-AZ duplica la instancia |
| IPv4 públicas | Por hora y dirección |
| Secrets Manager, ECR, CloudWatch | Por secreto, GB almacenado y GB ingerido |
| VPC, subnets, IAM, grupos de seguridad | Sin coste |

Los precios cambian según región y fecha: conviene calcularlos con AWS Pricing Calculator antes de aplicar.

Medidas para reducirlos:

- Un solo NAT Gateway, ya aplicado. A cambio, la salida a Internet depende de una zona.
- Servir el frontend desde S3 y CloudFront en lugar de Fargate. Se usa ECS aquí para tratar los tres servicios igual, pero para archivos estáticos sería mi primera optimización.
- Fargate Spot para el worker: el outbox tolera interrupciones.
- Apagar los entornos que no son de producción fuera de horario.
- Retención de registros de 14 días y limpieza de imágenes antiguas, ya aplicadas.
- Un presupuesto con alertas en AWS Budgets antes del primer `apply`.
