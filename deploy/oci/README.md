# QuOLab Nexus runtime and optional operator on OCI Always Free

This deployment creates an Oracle Linux 9 ARM VM, builds the isolated Python/Qiskit runtime image, and runs two bounded services behind Caddy HTTPS:
- **Quantum runtime**: authenticated, sandboxed Python/Qiskit execution.
- **Operator planner**: a separate service that proposes plans only. It is deployed without a model and remains inactive until configured.

No Supabase service-role key is placed on the VM. The runtime validates each user's bearer token against Supabase Auth and the active user profile. The operator never receives user JWTs or Supabase credentials.

## Resources

- Oracle Linux 9 on `VM.Standard.A1.Flex` (default: 2 OCPUs, 12 GB RAM)
- 100 GB boot volume (adjust to the available Always Free quota)
- Public subnet with inbound TCP 80/443
- Optional SSH ingress restricted to `ssh_ingress_cidr`
- Podman runtime and operator containers with read-only roots, temporary filesystems and resource limits
- Caddy reverse proxy with automatic TLS using a `nip.io` hostname

OCI capacity and Always Free eligibility vary by region and account. Terraform will not switch to a paid shape automatically.

## 1. Prepare OCI authentication

Use OCI Cloud Shell or a machine with Terraform and the OCI Terraform provider installed. Ensure the OCI CLI default profile exists at `~/.oci/config`. If it does not, run `oci setup config` and register the generated API public key in your OCI user profile.

Generate a dedicated SSH key locally; keep the private key private:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/quolab-runtime -C quolab-runtime
```

Copy only the contents of `~/.ssh/quolab-runtime.pub` into `ssh_public_key`. Set `ssh_ingress_cidr` to your current public IP with `/32`. Leave it empty if you will use OCI's console connection instead of SSH.

## 2. Configure and provision

```bash
cd deploy/oci
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars: region, compartment_ocid, public SSH key and your /32 CIDR.
terraform init
terraform validate
terraform plan
terraform apply
```

When provisioning finishes:

```bash
terraform output -raw runtime_url
terraform output -raw instance_public_ip
```

The first boot builds the quantum runtime image and may take several minutes. Bootstrap output is written to `/var/log/quolab-runtime-bootstrap.log`; the detected HTTPS URL is also written to `/opt/quolab-runtime-url.txt`.

## 3. Connect the MCP Edge Function

In the Supabase Dashboard for project `rtkcfbnoqbivylejhspv`, open **Edge Functions → Secrets** and set:

- `QUOLAB_RUNTIME_URL`: the exact HTTPS URL returned by `terraform output -raw runtime_url`
- `QUOLAB_OPERATOR_URL`: the same HTTPS host (for example `https://YOUR_RUNTIME_HOST`)
- `QUOLAB_OPERATOR_API_KEY`: the generated operator service key

The operator key is generated once during first boot and stored at `/opt/quolab-operator-api-key.txt`. Read it through your OCI console/SSH session with `sudo cat /opt/quolab-operator-api-key.txt`, then copy it directly into the Supabase secret. Keep it private: do not paste it into a model prompt or commit it to GitHub.

Do not add the service-role key to OCI or to the runtime. The MCP Edge Function already holds its own server-side Supabase credentials.

After setting the secrets, check `quolab.runtime.status` through the authenticated MCP endpoint, then run a harmless isolated test such as `print(1 + 1)`. The runtime rejects anonymous users, inactive profiles and requests outside the configured limits.

## 4. Add the small model later

The operator is intentionally deployed with no model configured. Its health endpoint is exposed at:

`GET https://YOUR_RUNTIME_HOST/operator-health`

Before model setup, it should report `unconfigured`. This is expected: the MCP host falls back to direct execution by the selected large model.

When you are ready to connect the small model, edit `/etc/quolab-operator.env` on the OCI VM and set:

- `QUOLAB_OPERATOR_MODEL_BASE_URL`: HTTPS OpenAI-compatible API base URL
- `QUOLAB_OPERATOR_MODEL_NAME`: exact small-model identifier
- `QUOLAB_OPERATOR_MODEL_API_KEY`: provider credential

Then restart `quolab-operator.service` and verify `/operator-health` reports `ready`. No code change or database migration should be required. The operator only proposes bounded plans; the MCP host validates tool schemas and executes each step. The small model does not change the selected large-model provider.

## 5. Verify and operate

- `GET https://YOUR_RUNTIME_HOST/health` should return the runtime health response.
- `GET https://YOUR_RUNTIME_HOST/operator-health` reports `unconfigured` before model setup and `ready` afterwards.
- The MCP tool `quolab.runtime.status` should report `available: true`.
- `quolab.runtime.execute_python` should return captured output for an authenticated user.
- Review `/var/log/quolab-runtime-bootstrap.log` and `journalctl -u quolab-runtime -u quolab-operator -u quolab-caddy` if startup fails.

## Security and cost notes

- No Supabase service-role key or provider API key is provisioned on the VM by default.
- The operator's service key is distinct from the small model's provider key.
- SSH is not opened to the world by default; configure a narrow `/32` CIDR if required.
- Caddy obtains and renews TLS certificates automatically. The `nip.io` hostname is a deployment convenience; use a domain you control for a stable production deployment.
- Always Free capacity is not guaranteed. If OCI reports insufficient A1 capacity, retry another availability domain/region rather than silently selecting a paid instance.
- Terraform state and `terraform.tfvars` are ignored by the local `.gitignore`; never commit them.
