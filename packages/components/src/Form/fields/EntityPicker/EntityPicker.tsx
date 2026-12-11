import React, { useState } from "react";
import clsx from "clsx";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import FindInPageIcon from "@mui/icons-material/FindInPage";

// Custom.
import { useStyles } from "./styles";
import { EntityPickerProps } from "@/Form/global";
import I18n from "@vocollege/app/dist/modules/Services/I18n";
import EntityPickerDialog from "./EntityPickerDialog";

const Picker: React.FC<EntityPickerProps> = (props) => {
  const {
    disabled = false,
    className,
    dialog = { open: false, types: [] },
    disableButtonLabel,
    buttonLabel,
    buttonColor,
    buttonTitle,
    icon,
  } = props;
  const classes = useStyles();
  const [open, setOpen] = useState(false);

  // Methods.

  const handleClose = () => {
    setOpen(false);
  };

  const handleOpen = () => {
    if (!disabled) setOpen(true);
  };

  return (
    <div className={clsx(classes.root, className)}>
      {disableButtonLabel && (
        <IconButton
          color={buttonColor || "success"}
          disabled={disabled}
          onClick={handleOpen}
          size="small"
          title={buttonTitle || I18n.get.entities.label.search}
        >
          {icon || <FindInPageIcon />}
        </IconButton>
      )}
      {!disableButtonLabel && (
        <Button
          variant="contained"
          color={buttonColor || "success"}
          disabled={disabled}
          onClick={handleOpen}
          size="small"
          startIcon={
            buttonLabel && typeof buttonLabel !== "string" ? undefined : (
              <FindInPageIcon />
            )
          }
        >
          {buttonLabel || I18n.get.entities.label.search}
        </Button>
      )}
      <EntityPickerDialog {...dialog} open={open && !disabled} onClose={handleClose} />
    </div>
  );
};

// Locking unmounts the previous picker, including any queued open or close handler.
const EntityPicker: React.FC<EntityPickerProps> = (props) =>
  <Picker key={props.disabled ? "locked" : "editable"} {...props} />;

export default EntityPicker;
