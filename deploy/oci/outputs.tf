data "oci_core_vnic_attachments" "runtime" {
  compartment_id = var.compartment_ocid
  instance_id    = oci_core_instance.runtime.id
}

data "oci_core_vnic" "runtime" {
  vnic_id = data.oci_core_vnic_attachments.runtime.vnic_attachments[0].vnic_id
}

locals {
  runtime_domain = "${replace(data.oci_core_vnic.runtime.public_ip_address, ".", "-")}.nip.io"
}

output "instance_public_ip" {
  description = "Public IPv4 address of the QuOLab runtime VM."
  value       = data.oci_core_vnic.runtime.public_ip_address
}

output "runtime_url" {
  description = "HTTPS URL served by Caddy using nip.io DNS and automatic TLS."
  value       = "https://${local.runtime_domain}"
}

output "ssh_command" {
  description = "SSH command; available only if ssh_ingress_cidr was configured."
  value       = "ssh opc@${data.oci_core_vnic.runtime.public_ip_address}"
}
