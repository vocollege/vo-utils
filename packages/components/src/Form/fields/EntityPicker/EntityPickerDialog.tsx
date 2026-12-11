import React, { useLayoutEffect, useRef, useState } from "react";
import { useApolloClient } from "@apollo/client";
import clsx from "clsx";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import LinearProgress from "@mui/material/LinearProgress";
import Dialog from "@mui/material/Dialog";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";
import AddIcon from "@mui/icons-material/Add";
import { toast } from "react-toastify";

// Custom.

import { SEARCH_CONTENT } from "@vocollege/app";
import { useStyles } from "./styles";
import { EntityPickerDialogProps, EntityPickerItem } from "@/Form/global";
import { getTemporaryId } from "@vocollege/app";
import VoTextField from "@/VoTextField";
import I18n from "@vocollege/app/dist/modules/Services/I18n";

const OpenDialog: React.FC<EntityPickerDialogProps> = (props) => {
  const {
    onSelect,
    onClose,
    open = false,
    types,
    primaryField,
    addNew,
    renderTitleField,
    query,
    category = "searchContent",
    variables = {},
    client,
    extraDetails,
    DialogProps,
  } = props;
  const classes = useStyles();
  const searchInput = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const request = useRef(0);
  const typingTimer = useRef<number>();
  const apollo = useApolloClient(client);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<EntityPickerItem[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  // A row or add button from a previous render belongs to that exact search.
  const displayedRequest = request.current;

  const endSession = () => {
    active.current = false;
    window.clearTimeout(typingTimer.current);
  };

  useLayoutEffect(() => {
    active.current = true;
    const focusTimer = window.setTimeout(() => {
      if (active.current) searchInput.current?.focus();
    }, 300);
    return () => {
      endSession();
      window.clearTimeout(focusTimer);
      request.current++;
    };
  }, []);

  const changeSearch = (value: string) => {
    if (!active.current) return;
    const version = ++request.current;
    const current = () => active.current && request.current === version;
    window.clearTimeout(typingTimer.current);
    setSearchResults(null);
    setSearchLoading(false);
    setSearchTerm(value);
    if (value.length <= 2) return;

    typingTimer.current = window.setTimeout(async () => {
      if (!current()) return;
      setSearchLoading(true);
      try {
        const { data } = await apollo.query({
          query: query || SEARCH_CONTENT,
          variables: { ...variables, search: value, types, ...(primaryField && { primaryField }) },
          fetchPolicy: "no-cache",
          context: { queryDeduplication: false },
        });
        if (current()) {
          const items = category.split(".").reduce((node: any, key) => node?.[key], data);
          setSearchResults(items || null);
        }
      } catch (error) {
        if (current()) toast.error((error as Error).message, { autoClose: false });
      } finally {
        if (current()) setSearchLoading(false);
      }
    }, 300);
  };

  const getType = (item: EntityPickerItem) => {
    // return item.type?.toLowerCase();
    return item.type?.charAt(0).toLowerCase() + item.type?.slice(1);
  };

  const getDetails = (item: EntityPickerItem) => {
    let type = getType(item);
    let typeString =
      type && I18n.get[type]?.label ? I18n.get[type]?.label : item.type;
    return (
      <Stack alignItems="center" spacing={1.5} direction="row">
        <Box>
          <span className={classes.rowItemDetailsLabel}>
            {I18n.get.misc.id}:
          </span>
          <span
          // className={classes.rowItemDetailsValue}
          >
            {item.id}
          </span>
        </Box>
        {typeString && typeString !== "" && (
          <Box>
            <span className={classes.rowItemDetailsLabel}>
              {I18n.get.misc.type}:
            </span>
            <span
            // className={classes.rowItemDetailsValue}
            >
              {type && I18n.get[type]?.label}
            </span>
          </Box>
        )}
        {extraDetails && <Box>{extraDetails(item)}</Box>}
      </Stack>
    );
  };

  const addNewItem = () => {
    selectItem({
      id: getTemporaryId(),
      title: searchTerm,
      type: types.join(","),
    });
  };

  const close = () => {
    if (active.current && onClose) {
      endSession();
      onClose();
    }
  };

  const canBeAdded = () => {
    if (!addNew || searchTerm === "" || (searchTerm !== "" && !searchResults)) {
      return false;
    }
    let foundItems = searchResults?.filter(
      (item: EntityPickerItem) =>
        searchTerm.trim().toLowerCase() === item.title.trim().toLowerCase()
    );
    return foundItems?.length === 0;
  };

  const selectItem = (item: EntityPickerItem) => {
    if (!active.current || request.current !== displayedRequest) return;
    // Invalidate before calling consumer code, including a synchronous reopen.
    if (onClose) endSession();
    onSelect?.(item);
    onClose?.();
  };

  const getTitle = (item: any) => {
    if (renderTitleField) {
      return renderTitleField(item);
    }
    return item.title || "";
  };

  return (
    <Dialog
      classes={{ paper: classes.dialogPaper }}
      {...DialogProps}
      open={open}
      onClose={close}
    >
      <DialogTitle classes={{ root: classes.dialogTitleRoot }}>
        <Typography
          variant="h6"
          component="div"
          className={classes.dialogTitle}
        >
          {I18n.get.entities.label.search}
        </Typography>
        <IconButton aria-label="close" onClick={close} size="large">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent classes={{ root: classes.dialogContentRoot }}>
        <div className={classes.fieldWrapper}>
          {searchLoading && (
            <LinearProgress
              classes={{ root: classes.searchResultLoaderRoot }}
              className={classes.searchResultLoader}
              color="secondary"
            />
          )}
          <VoTextField
            inputRef={searchInput}
            name="entity_picker_field"
            label={I18n.get.entities.label.search}
            value={searchTerm}
            onChange={(event) => changeSearch(event.target.value)}
            variant="filled"
            fullWidth
            type="text"
            required
            inputProps={{
              className: classes.fieldInput,
              autoComplete: "off",
            }}
          />
          {canBeAdded() && searchTerm !== "" && (
            <IconButton
              className={classes.addButton}
              aria-label="clear search field"
              onClick={() => addNewItem()}
              size="large"
            >
              <AddIcon />
            </IconButton>
          )}
          {searchTerm !== "" && (
            <IconButton
              className={classes.clearButton}
              aria-label="clear search field"
              onClick={() => changeSearch("")}
              size="large"
            >
              <CloseIcon />
            </IconButton>
          )}
        </div>
        {searchResults && searchResults.length === 0 && (
          <div className={classes.nothingFound}>
            {I18n.get.misc.nothingFound}
          </div>
        )}
        {searchResults && searchResults.length > 0 && (
          <div className={classes.searchResultWrapper}>
            <List
              component="nav"
              className={classes.searchResult}
              aria-label="select search result"
            >
              {searchResults.map((item: EntityPickerItem, i: number) => (
                <ListItem
                  key={`${item.type}-${item.id}`}
                  button
                  className={classes.searchResultItem}
                  onClick={() => selectItem(item)}
                >
                  <ListItemText
                    disableTypography={true}
                    primary={
                      <Typography
                        variant="subtitle1"
                        className={clsx(
                          classes.rowItemTitle,
//                          classes.textNoWrap
                        )}
                        sx={(theme: any) => ({
//                          lineHeight: "1rem",
                          overflow: "auto",
                          lineHeight: "1.5rem",
                          paddingTop: "0.3rem",
                          paddingBottom: "0.3rem",
                          whiteSpace: "wrap",
                        })}
                      >
                        {getTitle(item)}
                      </Typography>
                    }
                    secondary={getDetails(item)}
                  />
                </ListItem>
              ))}
            </List>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

// A close/reopen creates a distinct session even for the same search and field.
const EntityPickerDialog: React.FC<EntityPickerDialogProps> = (props) =>
  props.open ? <OpenDialog {...props} /> : null;

export default EntityPickerDialog;
