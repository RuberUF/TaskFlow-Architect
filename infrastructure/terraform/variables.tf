variable "name" {
  description = "Prefijo de los recursos."
  type        = string
  default     = "taskflow"
}

variable "region" {
  description = "Región de AWS."
  type        = string
  default     = "eu-west-1"
}

variable "domain_name" {
  description = "Dominio público de la aplicación, por ejemplo tareas.example.com."
  type        = string
}

variable "certificate_arn" {
  description = "ARN de un certificado de ACM válido para domain_name, en la misma región."
  type        = string
}

variable "image_tag" {
  description = "Etiqueta inmutable de las imágenes en ECR, por ejemplo el hash del commit."
  type        = string
}

variable "vpc_cidr" {
  description = "Rango de la VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "desired_count" {
  description = "Número de tareas por servicio. Con 0 se crea la infraestructura sin arrancar contenedores."
  type        = map(number)
  default = {
    web    = 1
    api    = 2
    worker = 1
  }
}

variable "database_instance_class" {
  description = "Clase de la instancia de RDS."
  type        = string
  default     = "db.t4g.micro"
}

variable "database_multi_az" {
  description = "Réplica en otra zona de disponibilidad. Duplica el coste de la instancia."
  type        = bool
  default     = false
}

variable "log_retention_days" {
  description = "Días que CloudWatch conserva los registros."
  type        = number
  default     = 14
}
