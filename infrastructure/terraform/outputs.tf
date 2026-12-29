output "alb_dns_name" {
  description = "Destino del registro DNS de domain_name."
  value       = aws_lb.main.dns_name
}

output "ecr_repository_urls" {
  description = "Repositorios donde publicar cada imagen."
  value       = { for name, repository in aws_ecr_repository.service : name => repository.repository_url }
}

output "database_endpoint" {
  description = "Dirección de RDS, accesible solo desde la VPC."
  value       = aws_db_instance.main.endpoint
}

output "database_admin_secret_arn" {
  description = "Secreto con la clave de administración que gestiona RDS."
  value       = aws_db_instance.main.master_user_secret[0].secret_arn
}

output "app_secret_names" {
  description = "Secretos que deben cargarse antes de arrancar los servicios."
  value       = [for secret in aws_secretsmanager_secret.app : secret.name]
}
