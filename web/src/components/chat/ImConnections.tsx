import { Modal } from "../../ui";
import ImBotsSettings from "../system/ImBotsSettings";
export default function ImConnections({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="手机控制" size="xl">
      <ImBotsSettings />
    </Modal>
  );
}
