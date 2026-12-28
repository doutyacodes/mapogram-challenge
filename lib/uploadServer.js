// Deletes uploaded images from the upload server over SFTP. Server-only.
// Login comes from the environment: SFTP_HOST, SFTP_PORT, SFTP_USER, SFTP_PASSWORD.
import Client from "ssh2-sftp-client";

const NEWS_IMAGES_DIR = "/home/devusr/public_html/testusr/images";

export async function deleteNewsImage(filename) {
  const { SFTP_HOST, SFTP_PORT, SFTP_USER, SFTP_PASSWORD } = process.env;
  if (!SFTP_HOST || !SFTP_USER || !SFTP_PASSWORD) {
    console.warn("SFTP settings missing: old image was not deleted");
    return;
  }
  // The name comes from a stored URL; only accept a plain file name
  if (!/^[\w-][\w.-]*$/.test(filename || "")) return;

  const sftp = new Client();
  try {
    await sftp.connect({
      host: SFTP_HOST,
      port: Number(SFTP_PORT || 22),
      username: SFTP_USER,
      password: SFTP_PASSWORD,
    });
    const remotePath = `${NEWS_IMAGES_DIR}/${filename}`;
    if (await sftp.exists(remotePath)) await sftp.delete(remotePath);
  } finally {
    await sftp.end();
  }
}
