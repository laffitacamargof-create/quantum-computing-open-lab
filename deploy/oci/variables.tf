variable "region" {
  description = "OCI region, for example us-ashburn-1."
  type        = string
}

variable "compartment_ocid" {
  description = "OCI compartment OCID where the free-tier runtime will be created."
  type        = string
}

variable "ssh_public_key" {
  description = "Public half of a dedicated Ed25519 SSH key. Never put the private key in this repository."
  type        = string
  sensitive   = true
}

variable "ssh_ingress_cidr" {
  description = "Your current public IP in CIDR notation (for example 203.0.113.8/32). Empty disables SSH ingress."
  type        = string
  default     = ""
  validation {
    condition     = var.ssh_ingress_cidr == "" || can(cidrhost(var.ssh_ingress_cidr, 0))
    error_message = "ssh_ingress_cidr must be empty or a valid CIDR such as your.public.ip/32."
  }
}

variable "shape" {
  description = "Free-tier ARM shape."
  type        = string
  default     = "VM.Standard.A1.Flex"
}

variable "ocpus" {
  description = "OCPUs allocated to the runtime VM."
  type        = number
  default     = 2
}

variable "memory_in_gbs" {
  description = "RAM allocated to the runtime VM."
  type        = number
  default     = 12
}

variable "boot_volume_gb" {
  description = "Boot volume size; keep within your available Always Free block-volume quota."
  type        = number
  default     = 100
}

variable "image_id" {
  description = "Optional Oracle Linux 9 image OCID. Leave empty to select the newest compatible image."
  type        = string
  default     = ""
}

variable "repo_branch" {
  description = "Git branch containing the runtime Dockerfile and service."
  type        = string
  default     = "feat/nexus-superagent-mcp-core"
  validation {
    condition     = can(regex("^[A-Za-z0-9._/-]+$", var.repo_branch))
    error_message = "repo_branch may contain only letters, numbers, dot, underscore, slash and dash."
  }
}

variable "supabase_url" {
  description = "QuOLab Supabase project URL."
  type        = string
  default     = "https://rtkcfbnoqbivylejhspv.supabase.co"
}

variable "supabase_anon_key" {
  description = "Public Supabase publishable/anon key. This is not a service-role secret."
  type        = string
  sensitive   = true
  default     = "sb_publishable_xo_Fyb_LQT3T5i3LQ1JNTw_NtLm2Zjd"
}

variable "allowed_origins" {
  description = "Comma-separated browser origins allowed by the runtime."
  type        = string
  default     = "https://laffitacamargof-create.github.io"
}

variable "instance_name" {
  description = "OCI instance display name."
  type        = string
  default     = "quolab-nexus-runtime"
}
