import React, { useState, useRef } from "react";
import Box from "@mui/material/Box";
import Fab from "@mui/material/Fab";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import { Workbook, AddWorksheetOptions } from "exceljs";
import { saveAs } from "file-saver";
import { toast } from "react-toastify";
import { useApolloClient } from "@apollo/client";
// Custom.
import { DownloadExcelButtonProps, Sheet } from "./global";
import I18n from "@vocollege/app/dist/modules/Services/I18n";

const DownloadExcelButton: React.FC<DownloadExcelButtonProps> = (props) => {
  const { filename, sheets, query, queryProps, sx, handleExcelQueryData} = props;
  const client = useApolloClient();
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);

  const handleClick = async () => {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    try {
      let exportSheets = sheets;
      if (query) {
        // Every export must reach the backend, including identical repeat exports.
        const result = await client.query({query, variables: queryProps, fetchPolicy: "no-cache", errorPolicy: "none"});
        exportSheets = handleExcelQueryData ? handleExcelQueryData(result.data) : result.data;
      }
      if (!exportSheets?.length) return;
      const workbook = createWorkbook(exportSheets);
      const data = await workbook.xlsx.writeBuffer();
      saveAs(new Blob([data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }), filename);
    } catch {
      toast.error("Exporten kunde inte skapas. Försök igen.");
    } finally {
      pending.current = false;
      setLoading(false);
    }
  };

  const createWorkbook = (sheets) => {
    const newWorkbook = new Workbook();

    sheets.map((v: Sheet) => {
      const options: Partial<AddWorksheetOptions> = {
        pageSetup: {
          paperSize: 9,
          fitToPage: true,
          fitToHeight: 0,
          fitToWidth: 1,
        },
      };
      if (v?.properties) {
        options.properties = v.properties;
      }
      const sheet = newWorkbook.addWorksheet(v.name, options);

      sheet.addRows(v.rows || []);

      let column01 = sheet.getColumn(1);
      column01.width = 35;
      column01.alignment = { wrapText: true };

      let column03 = sheet.getColumn(3);
      column03.width = 30;
      column03.alignment = { horizontal: "right", vertical: "top" };
    });

    return newWorkbook;
  };

  if (!query && !sheets) return <></>;

  return (
    <Box>
      <Fab
        size="medium"
        color="secondary"
        variant="extended"
        onClick={handleClick}
        disabled={loading}
        sx={[{
          position: "fixed",
          bottom: 16,
          right: 16,
        }, ...(sx && Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        <FileDownloadIcon sx={{ mr: 0.5 }} />
        {I18n.get.actions.downloadExcel}
      </Fab>
    </Box>
  );
};

export default DownloadExcelButton;
