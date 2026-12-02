# QuOLab Nexus remote runtime on OCI Always Free

This deployment creates a small Oracle Linux 9 ARM VM, builds the repository's isolated Python/Qiskit image with Podman, and publishes the runtime and optional operator behind Caddy HTTPS. It does not put a Supabase service-role key on the VM. The runtime validates each user's bearer token against Supabase Auth and the active user profile. The operator is deployed with no model configured; it remains inactive and the MCP host falls back to direct large-model execution until you add a small model.

## Resources

- Oracle Linux 9 on \`VM.Standard.A1.Flex\` (default: 2 OCPUs, 12 GB RAM)
- 100 GB boot volume (adjust to the available Always Free quota)
- Public subnet with inbound TCP 80/443
- Optional SSH ingress restricted to \`ssh_ingress_cidr\`
- Podman runtime container with read-only root, a temporary filesystem, memory/CPU/PID limits
- Caddy reverse proxy with automatic TLS using a \`nip.io\` hostname

OCI capacity and Always Free eligibility vary by region and account. Terraform will not switch to a paid shape automatically.

## 1. Prepare OCI authentication

Use OCI Cloud Shell or a machine with Terraform and the OCI Terraform provider installed. Ensure the OCI CLI default profile exists at \`~/.oci/config\`. If it does not, run \`oci setup config\` and register the generated API public key in your OCI user profile.

Generate a dedicated SSH key locally; keep the private key private:

\`\`\`bash
ssh-keygen -t ed25519 -f ~/.ssh/quolab-runtime -C quolab-runtime
\`\`\`

Copy only the contents of \`~/.ssh/quolab-runtime.pub\` into \`ssh_public_key\`. Set \`ssh_ingress_cidr\` to your current public IP with \`/32\`. Leave it empty if you will use OCI's console connection instead of SSH.

## 2. Configure and provision

\`\`\`bash
cd deploy/oci
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars: region, compartment_ocid, public SSH key and your /32 CIDR.
terraform init
terraform validate
terraform plan
terraform apply
\`\`\`

When provisioning finishes:

\`\`\`bash
terraform output -raw runtime_url
terraform output -raw instance_public_ip
\`\`\`

The first boot builds the quantum runtime image and may take several minutes. Bootstrap output is written to \`/var/log/quolab-runtime-bootstrap.log\`; the detected HTTPS URL is also written to \`/opt/quolab-runtime-url.txt\`.

## 3. Connect the MCP Edge Function

In the Supabase Dashboard for project \`rtkcfbnoqbivylejhspv\`, open **Edge Functions → Secrets** and set:

- Name: \`QUOLAB_RUNTIME_URL\`
- Value: the exact HTTPS URL returned by \`terraform output -raw runtime_url\`

Do not add the service-role key to OCI or to the runtime. The MCP Edge Function already holds its own server-side Supabase credentials.\n\nFor the optional operator, copy the generated service key from \\`/opt/quolab-operator-api-key.txt\\` using your OCI console/SSH session, then set these Edge Function secrets:\n\n- \\`QUOLAB_OPERATOR_URL\\`: the same HTTPS runtime host (for example \\`https://YOUR_RUNTIME_HOST\\`)\n- \\`QUOLAB_OPERATOR_API_KEY\\`: the generated operator service key\n\nKeep that key private. Do not paste it into a model prompt or commit it to GitHub.

After setting the secret, check \`quolab.runtime.status\` through the authenticated MCP endpoint, then run a harmless isolated test such as \`print(1 + 1)\`. The runtime rejects anonymous users, inactive profiles, and requests outside the configured limits.

## 5. Verify and operate

- \`GET https://YOUR_RUNTIME_HOST/health\` should return the health response.
- The MCP tool \`quolab.runtime.status\` should report \`available: true\`.
- \`quolab.runtime.execute_python\` should return the captured output for an authenticated user.
- Review \`/var/log/quolab-runtime-bootstrap.log\` and \`journalctl -u quolab-runtime -u quolab-caddy\` if startup fails.

## Security and cost notes

- No Supabase service-role key or provider API key is provisioned on the VM.
- SSH is not opened to the world by default; configure a narrow \`/32\` CIDR if required.
- Caddy obtains and renews TLS certificates automatically. The \`nip.io\` hostname is a deployment convenience; use a domain you control for a stable production deployment.
- Always Free capacity is not guaranteed. If OCI reports insufficient A1 capacity, retry another availability domain/region rather than silently selecting a paid instance.
- Terraform state and \`terraform.tfvars\` are ignored by the local \`.gitignore\`; never commit them.
