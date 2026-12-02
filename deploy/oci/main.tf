data "oci_identity_availability_domains" "ads" {
  compartment_id = var.compartment_ocid
}

data "oci_core_images" "ol9" {
  count                    = var.image_id == "" ? 1 : 0
  compartment_id           = var.compartment_ocid
  operating_system         = "Oracle Linux"
  operating_system_version = "9"
  shape                    = var.shape
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

resource "oci_core_vcn" "runtime" {
  compartment_id = var.compartment_ocid
  cidr_block     = "10.42.0.0/16"
  display_name   = "quolab-nexus-runtime-vcn"
  dns_label      = "quolabnexus"
}

resource "oci_core_internet_gateway" "runtime" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.runtime.id
  display_name   = "quolab-nexus-runtime-igw"
  enabled        = true
}

resource "oci_core_route_table" "runtime" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.runtime.id
  display_name   = "quolab-nexus-runtime-route-table"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.runtime.id
  }
}

resource "oci_core_security_list" "runtime" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.runtime.id
  display_name   = "quolab-nexus-runtime-security"

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options {
      min = 80
      max = 80
    }
  }

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options {
      min = 443
      max = 443
    }
  }

  dynamic "ingress_security_rules" {
    for_each = var.ssh_ingress_cidr == "" ? [] : [var.ssh_ingress_cidr]
    content {
      protocol = "6"
      source   = ingress_security_rules.value
      tcp_options {
        min = 22
        max = 22
      }
    }
  }

  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }
}

resource "oci_core_subnet" "runtime" {
  compartment_id            = var.compartment_ocid
  vcn_id                    = oci_core_vcn.runtime.id
  cidr_block                = "10.42.1.0/24"
  display_name              = "quolab-nexus-runtime-public-subnet"
  dns_label                 = "runtime"
  route_table_id            = oci_core_route_table.runtime.id
  security_list_ids         = [oci_core_security_list.runtime.id]
  prohibit_public_ip_on_vnic = false
}

locals {
  runtime_env = join("\n", [
    "SUPABASE_URL=${var.supabase_url}",
    "SUPABASE_ANON_KEY=${var.supabase_anon_key}",
    "QUOLAB_ALLOWED_ORIGINS=${var.allowed_origins}",
    "PORT=7860",
    "HOME=/tmp"
  ]) + "\n"
}

resource "oci_core_instance" "runtime" {
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  compartment_id      = var.compartment_ocid
  display_name        = var.instance_name
  shape               = var.shape

  shape_config {
    ocpus         = var.ocpus
    memory_in_gbs = var.memory_in_gbs
  }

  create_vnic_details {
    assign_public_ip = true
    hostname_label   = "quolabnexus"
    subnet_id        = oci_core_subnet.runtime.id
  }

  source_details {
    source_type             = "image"
    source_id               = var.image_id != "" ? var.image_id : data.oci_core_images.ol9[0].images[0].id
    boot_volume_size_in_gbs = var.boot_volume_gb
  }

  metadata = {
    ssh_authorized_keys = var.ssh_public_key
    user_data           = base64encode(templatefile("${path.module}/cloud-init.sh.tftpl", {
      repo_branch     = var.repo_branch
      runtime_env_b64 = base64encode(local.runtime_env)
    }))
  }

  preserve_boot_volume = false
}
